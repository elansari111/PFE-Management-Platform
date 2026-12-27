import { Router } from 'express'
import multer from 'multer'
import { logger } from '../utils/logger.js'
import { z } from 'zod'
import { query } from '../config/db.js'
import { env } from '../config/env.js'
import { authenticateJWT, authorizeRoles } from '../middleware/auth.js'
import { validateBody } from '../middleware/validate.js'
import { generateAssistantReply } from '../services/aiService.js'
import { extractAttachment, transcribeAudio } from '../services/attachmentService.js'
import { notifyTaskAssigned } from '../services/notificationService.js'
import { fetchGithubRepoContext } from '../services/githubService.js'
import { ForbiddenError, NotFoundError, BadRequestError } from '../utils/errors.js'

const router = Router()

const chatSchema = z.object({
  projectId: z.coerce.number().int().positive().optional().nullable(),
  githubUrl: z.string().trim().max(300).optional().nullable(),
  mode: z
    .enum(['chat', 'summary', 'report_plan', 'defense_prep', 'meeting_agenda', 'risk_alerts'])
    .optional()
    .default('chat'),
  message: z.string().trim().min(1, 'Le message est obligatoire').max(2000),
  // Derniers échanges, pour que l'assistant garde le fil de la conversation
  attachment: z
    .object({ name: z.string().max(200), text: z.string().max(12000) })
    .optional()
    .nullable(),
  history: z
    .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().max(6000) }))
    .max(8)
    .optional()
    .default([]),
})

const dueDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable()
const priority = z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).optional().default('MEDIUM')
const title = z.string().trim().min(2).max(200)
const projectId = z.coerce.number().int().positive()

const confirmActionSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('CREATE_TASK'),
    payload: z.object({
      projectId,
      title,
      priority,
      status: z.enum(['TODO', 'IN_PROGRESS', 'DONE', 'BLOCKED']).optional().default('TODO'),
      dueDate,
    }),
  }),
  z.object({
    type: z.literal('CREATE_TASKS'),
    payload: z.object({
      projectId,
      tasks: z
        .array(z.object({ title, priority, dueDate, assignedTo: z.number().int().positive().optional() }))
        .min(1)
        .max(10),
    }),
  }),
])

router.get('/status', authenticateJWT, (_req, res) => {
  res.status(200).json({
    configured: Boolean(env.ai.apiKey),
    provider: env.ai.provider,
    model: env.ai.model,
  })
})

// Historique : chacun ne lit et n'efface que ses propres messages
router.get('/history', authenticateJWT, async (req, res, next) => {
  try {
    const rows = await query(
      'SELECT id, role, content, created_at FROM ai_messages WHERE user_id = ? AND project_id <=> ? ORDER BY id DESC LIMIT 40',
      [req.user.id, Number(req.query.projectId) || null]
    )
    return res
      .status(200)
      .json(rows.reverse().map((m) => ({ id: m.id, role: m.role, content: m.content, createdAt: m.created_at })))
  } catch (err) {
    return next(err)
  }
})

router.delete('/history', authenticateJWT, async (req, res, next) => {
  try {
    await query('DELETE FROM ai_messages WHERE user_id = ? AND project_id <=> ?', [
      req.user.id,
      Number(req.query.projectId) || null,
    ])
    return res.status(204).send()
  } catch (err) {
    return next(err)
  }
})

// Fichiers gardés en mémoire seulement : rien n'est écrit sur le disque
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 3 * 1024 * 1024, files: 1 } })

const singleFile = (req, res, next) =>
  upload.single('file')(req, res, (err) => {
    if (err) return next(new BadRequestError('Fichier trop volumineux (3 Mo maximum).'))
    if (!req.file) return next(new BadRequestError('Aucun fichier reçu.'))
    return next()
  })

router.post('/attachment', authenticateJWT, singleFile, async (req, res, next) => {
  try {
    const name = Buffer.from(req.file.originalname, 'latin1').toString('utf8').slice(0, 200)
    return res.status(200).json({ name, text: await extractAttachment(req.file) })
  } catch (err) {
    return next(err)
  }
})

router.post('/transcribe', authenticateJWT, singleFile, async (req, res, next) => {
  try {
    return res.status(200).json({ text: await transcribeAudio(req.file) })
  } catch (err) {
    return next(err)
  }
})

router.post('/chat', authenticateJWT, validateBody(chatSchema), async (req, res, next) => {
  try {
    const { projectId, githubUrl, mode, message, history, attachment } = req.body
    let context = { project: null, tasks: [], deliverables: [], meetings: [], github: null }

    if (projectId) {
      const projects = await query('SELECT * FROM projects WHERE id = ?', [projectId])
      if (projects.length === 0) throw new NotFoundError('Projet introuvable')

      if (req.user.role === 'STUDENT') {
        const membership = await query(
          'SELECT id FROM project_members WHERE project_id = ? AND user_id = ?',
          [projectId, req.user.id]
        )
        if (membership.length === 0) {
          throw new ForbiddenError('Vous ne pouvez interroger l’assistant que sur vos projets.')
        }
      }

      const [tasks, deliverables, meetings] = await Promise.all([
        query('SELECT id, title, status, priority, due_date, assigned_to FROM tasks WHERE project_id = ?', [
          projectId,
        ]),
        query('SELECT id, title, type, version, status, comment FROM deliverables WHERE project_id = ?', [
          projectId,
        ]),
        query(
          'SELECT id, title, meeting_type, scheduled_at, status FROM supervision_meetings WHERE project_id = ?',
          [projectId]
        ),
      ])

      const members =
        (await query(
          `SELECT u.id, u.first_name, u.last_name, u.role FROM project_members pm
           JOIN users u ON u.id = pm.user_id WHERE pm.project_id = ?`,
          [projectId]
        )) || []

      context = {
        members,
        project: projects[0],
        tasks,
        deliverables,
        meetings,
        github: null,
      }
    }

    if (req.user.role === 'ADMIN') {
      const rows =
        (await query(
          `SELECT p.title, p.status,
             (SELECT COUNT(*) FROM project_members pm JOIN users u ON u.id = pm.user_id
              WHERE pm.project_id = p.id AND u.role = 'STUDENT') AS students,
             (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id AND t.status <> 'DONE'
              AND t.due_date < CURDATE()) AS late
           FROM projects p ORDER BY p.id DESC LIMIT 30`
        )) || []
      context.overview = rows.map((p) => `${p.title} (${p.status}, ${p.students} étudiant(s), ${p.late} en retard)`).join('; ')
    }

    const effectiveGithubUrl = githubUrl || context.project?.github_url || null
    if (effectiveGithubUrl) {
      context.github = await fetchGithubRepoContext(effectiveGithubUrl)
    }

    const [me] = (await query('SELECT first_name FROM users WHERE id = ?', [req.user.id])) || []

    const result = await generateAssistantReply({
      history,
      attachment,
      user: { id: req.user.id, firstName: me?.first_name },
      context,
      mode,
      message,
      userRole: req.user.role,
    })

    // Un échec d'enregistrement ne doit pas faire perdre la réponse
    try {
      await query('INSERT INTO ai_messages (user_id, project_id, role, content) VALUES (?, ?, ?, ?), (?, ?, ?, ?)', [
        req.user.id, projectId || null, 'user', attachment ? `${message}\n📎 ${attachment.name}` : message,
        req.user.id, projectId || null, 'assistant', result.reply,
      ])
    } catch (err) {
      logger.error(`Historique IA non enregistré : ${err.message}`)
    }
    return res.status(200).json(result)
  } catch (err) {
    return next(err)
  }
})

router.post(
  '/confirm-action',
  authenticateJWT,
  authorizeRoles('ADMIN', 'SUPERVISOR'),
  validateBody(confirmActionSchema),
  async (req, res, next) => {
    try {
      const { type, payload } = req.body
      const projects = await query('SELECT id, title FROM projects WHERE id = ?', [payload.projectId])
      if (projects.length === 0) throw new NotFoundError('Projet introuvable')

      if (type === 'CREATE_TASKS') {
        const members = await query(
          `SELECT u.id FROM project_members pm JOIN users u ON u.id = pm.user_id
           WHERE pm.project_id = ? AND u.role = 'STUDENT'`,
          [payload.projectId]
        )
        const allowed = new Set(members.map((m) => m.id))
        // Tout est vérifié avant de créer la première tâche
        if (payload.tasks.some((t) => t.assignedTo && !allowed.has(t.assignedTo))) {
          throw new BadRequestError('Une tâche est affectée à une personne hors de l’équipe.')
        }
        for (const task of payload.tasks) {
          await query(
            'INSERT INTO tasks (title, status, priority, project_id, due_date, assigned_to) VALUES (?, ?, ?, ?, ?, ?)',
            [task.title, 'TODO', task.priority, payload.projectId, task.dueDate ?? null, task.assignedTo ?? null]
          )
          if (task.assignedTo) await notifyTaskAssigned(task.assignedTo, task.title, projects[0].title)
        }
        return res.status(201).json({ executed: true, type, count: payload.tasks.length })
      }

      const result = await query(
        'INSERT INTO tasks (title, status, priority, project_id, due_date) VALUES (?, ?, ?, ?, ?)',
        [payload.title, payload.status, payload.priority, payload.projectId, payload.dueDate ?? null]
      )

      return res.status(201).json({
        executed: true,
        type: 'CREATE_TASK',
        taskId: result.insertId,
      })
    } catch (err) {
      return next(err)
    }
  }
)

export default router
