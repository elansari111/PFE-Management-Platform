import { Router } from 'express'
import { z } from 'zod'
import { query } from '../config/db.js'
import { env } from '../config/env.js'
import { authenticateJWT, authorizeRoles } from '../middleware/auth.js'
import { validateBody } from '../middleware/validate.js'
import { generateAssistantReply } from '../services/aiService.js'
import { fetchGithubRepoContext } from '../services/githubService.js'
import { ForbiddenError, NotFoundError } from '../utils/errors.js'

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
  history: z
    .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().max(6000) }))
    .max(8)
    .optional()
    .default([]),
})

const confirmActionSchema = z.object({
  type: z.enum(['CREATE_TASK']),
  payload: z.object({
    projectId: z.coerce.number().int().positive(),
    title: z.string().trim().min(2).max(200),
    priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).optional().default('MEDIUM'),
    status: z.enum(['TODO', 'IN_PROGRESS', 'DONE', 'BLOCKED']).optional().default('TODO'),
    dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  }),
})

router.get('/status', authenticateJWT, (_req, res) => {
  res.status(200).json({
    configured: Boolean(env.ai.apiKey),
    provider: env.ai.provider,
    model: env.ai.model,
  })
})

router.post('/chat', authenticateJWT, validateBody(chatSchema), async (req, res, next) => {
  try {
    const { projectId, githubUrl, mode, message, history } = req.body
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

      context = {
        project: projects[0],
        tasks,
        deliverables,
        meetings,
        github: null,
      }
    }

    const effectiveGithubUrl = githubUrl || context.project?.github_url || null
    if (effectiveGithubUrl) {
      context.github = await fetchGithubRepoContext(effectiveGithubUrl)
    }

    const [me] = (await query('SELECT first_name FROM users WHERE id = ?', [req.user.id])) || []

    const result = await generateAssistantReply({
      history,
      user: { id: req.user.id, firstName: me?.first_name },
      context,
      mode,
      message,
      userRole: req.user.role,
    })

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
      const { payload } = req.body
      const projects = await query('SELECT id FROM projects WHERE id = ?', [payload.projectId])
      if (projects.length === 0) throw new NotFoundError('Projet introuvable')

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
