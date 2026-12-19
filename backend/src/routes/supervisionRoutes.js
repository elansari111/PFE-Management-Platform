import { Router } from 'express'
import { z } from 'zod'
import { query } from '../config/db.js'
import { authenticateJWT, authorizeRoles } from '../middleware/auth.js'
import { validateBody } from '../middleware/validate.js'
import { createNotification } from '../services/notificationService.js'
import { NotFoundError } from '../utils/errors.js'

const router = Router()

const meetingCreateSchema = z.object({
  projectId: z.coerce.number().int().positive('projectId est obligatoire'),
  title: z.string().trim().min(3, 'Le titre doit contenir au moins 3 caractères').max(200),
  meetingType: z.enum(['FOLLOW_UP', 'JURY_DEFENSE', 'REVIEW']).optional().default('FOLLOW_UP'),
  scheduledAt: z.string().min(10, 'La date et heure sont obligatoires'),
  location: z.string().trim().max(255).optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
})

const meetingStatusSchema = z.object({
  status: z.enum(['SCHEDULED', 'COMPLETED', 'CANCELLED']),
  notes: z.string().trim().max(2000).optional().nullable(),
})

const evaluationCreateSchema = z.object({
  projectId: z.coerce.number().int().positive('projectId est obligatoire'),
  score: z.coerce.number().min(0, 'La note minimale est 0').max(20, 'La note maximale est 20'),
  comments: z.string().trim().max(2000).optional().nullable(),
})

function mapMeeting(row) {
  return {
    id: row.id,
    projectId: row.project_id,
    projectTitle: row.project_title,
    supervisorId: row.supervisor_id,
    supervisorName: row.supervisor_first_name
      ? `${row.supervisor_first_name} ${row.supervisor_last_name}`.trim()
      : null,
    title: row.title,
    meetingType: row.meeting_type,
    scheduledAt: row.scheduled_at,
    location: row.location,
    notes: row.notes,
    status: row.status,
    createdAt: row.created_at,
  }
}

function mapEvaluation(row) {
  return {
    id: row.id,
    projectId: row.project_id,
    projectTitle: row.project_title,
    evaluatorId: row.evaluator_id,
    evaluatorName: row.evaluator_first_name
      ? `${row.evaluator_first_name} ${row.evaluator_last_name}`.trim()
      : null,
    score: Number(row.score),
    comments: row.comments,
    evaluatedAt: row.evaluated_at,
  }
}

// Annuaire des encadrants (SUPERVISOR / ADMIN)
router.get('/supervisors', authenticateJWT, async (_req, res, next) => {
  try {
    const rows = await query(
      `SELECT u.id, u.first_name, u.last_name, u.email, u.role, u.active,
              (SELECT COUNT(*) FROM project_members pm WHERE pm.user_id = u.id) AS projects_count,
              (SELECT COUNT(*) FROM supervision_meetings sm WHERE sm.supervisor_id = u.id) AS meetings_count
       FROM users u
       WHERE u.role IN ('SUPERVISOR', 'ADMIN') AND u.active = 1
       ORDER BY u.role DESC, u.last_name ASC`
    )
    return res.status(200).json(
      rows.map((r) => ({
        id: r.id,
        firstName: r.first_name,
        lastName: r.last_name,
        email: r.email,
        role: r.role,
        projectsCount: Number(r.projects_count || 0),
        meetingsCount: Number(r.meetings_count || 0),
      }))
    )
  } catch (err) {
    return next(err)
  }
})

// Liste des réunions de suivi / soutenances
router.get('/meetings', authenticateJWT, async (req, res, next) => {
  try {
    const conditions = []
    const params = []
    if (req.query.projectId) {
      conditions.push('sm.project_id = ?')
      params.push(Number(req.query.projectId))
    }
    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
    const rows = await query(
      `SELECT sm.*, p.title AS project_title,
              u.first_name AS supervisor_first_name, u.last_name AS supervisor_last_name
       FROM supervision_meetings sm
       JOIN projects p ON p.id = sm.project_id
       LEFT JOIN users u ON u.id = sm.supervisor_id
       ${whereClause}
       ORDER BY sm.scheduled_at DESC`,
      params
    )
    return res.status(200).json(rows.map(mapMeeting))
  } catch (err) {
    return next(err)
  }
})

// Planifier une réunion
router.post(
  '/meetings',
  authenticateJWT,
  authorizeRoles('ADMIN', 'SUPERVISOR'),
  validateBody(meetingCreateSchema),
  async (req, res, next) => {
    try {
      const { projectId, title, meetingType, scheduledAt, location, notes } = req.body
      const projects = await query('SELECT id, title FROM projects WHERE id = ?', [projectId])
      if (projects.length === 0) throw new NotFoundError('Projet introuvable')

      const formattedDatetime = scheduledAt.replace('T', ' ').slice(0, 19)
      const result = await query(
        `INSERT INTO supervision_meetings
         (project_id, supervisor_id, title, meeting_type, scheduled_at, location, notes, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'SCHEDULED')`,
        [projectId, req.user.id, title, meetingType, formattedDatetime, location ?? null, notes ?? null]
      )

      const members = await query('SELECT user_id FROM project_members WHERE project_id = ?', [projectId])
      for (const m of members) {
        if (m.user_id !== req.user.id) {
          await createNotification({
            userId: m.user_id,
            type: 'SYSTEM',
            title: 'Réunion d’encadrement planifiée',
            message: `Réunion « ${title} » pour le projet « ${projects[0].title} ».`,
          })
        }
      }

      const [created] = await query(
        `SELECT sm.*, p.title AS project_title,
                u.first_name AS supervisor_first_name, u.last_name AS supervisor_last_name
         FROM supervision_meetings sm
         JOIN projects p ON p.id = sm.project_id
         LEFT JOIN users u ON u.id = sm.supervisor_id
         WHERE sm.id = ?`,
        [result.insertId]
      )
      return res.status(201).json(mapMeeting(created))
    } catch (err) {
      return next(err)
    }
  }
)

// Mettre à jour le statut / notes d'une réunion
router.patch(
  '/meetings/:id',
  authenticateJWT,
  authorizeRoles('ADMIN', 'SUPERVISOR'),
  validateBody(meetingStatusSchema),
  async (req, res, next) => {
    try {
      const id = Number(req.params.id)
      const existing = await query('SELECT id FROM supervision_meetings WHERE id = ?', [id])
      if (existing.length === 0) throw new NotFoundError('Réunion introuvable')

      await query(
        'UPDATE supervision_meetings SET status = ?, notes = COALESCE(?, notes) WHERE id = ?',
        [req.body.status, req.body.notes ?? null, id]
      )
      const [updated] = await query(
        `SELECT sm.*, p.title AS project_title,
                u.first_name AS supervisor_first_name, u.last_name AS supervisor_last_name
         FROM supervision_meetings sm
         JOIN projects p ON p.id = sm.project_id
         LEFT JOIN users u ON u.id = sm.supervisor_id
         WHERE sm.id = ?`,
        [id]
      )
      return res.status(200).json(mapMeeting(updated))
    } catch (err) {
      return next(err)
    }
  }
)

// Supprimer une réunion
router.delete(
  '/meetings/:id',
  authenticateJWT,
  authorizeRoles('ADMIN', 'SUPERVISOR'),
  async (req, res, next) => {
    try {
      const id = Number(req.params.id)
      const result = await query('DELETE FROM supervision_meetings WHERE id = ?', [id])
      if (result.affectedRows === 0) throw new NotFoundError('Réunion introuvable')
      return res.status(204).send()
    } catch (err) {
      return next(err)
    }
  }
)

// Liste des évaluations
router.get('/evaluations', authenticateJWT, async (req, res, next) => {
  try {
    const conditions = []
    const params = []
    if (req.query.projectId) {
      conditions.push('se.project_id = ?')
      params.push(Number(req.query.projectId))
    }
    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
    const rows = await query(
      `SELECT se.*, p.title AS project_title,
              u.first_name AS evaluator_first_name, u.last_name AS evaluator_last_name
       FROM supervision_evaluations se
       JOIN projects p ON p.id = se.project_id
       LEFT JOIN users u ON u.id = se.evaluator_id
       ${whereClause}
       ORDER BY se.evaluated_at DESC`,
      params
    )
    return res.status(200).json(rows.map(mapEvaluation))
  } catch (err) {
    return next(err)
  }
})

// Créer une évaluation
router.post(
  '/evaluations',
  authenticateJWT,
  authorizeRoles('ADMIN', 'SUPERVISOR'),
  validateBody(evaluationCreateSchema),
  async (req, res, next) => {
    try {
      const { projectId, score, comments } = req.body
      const projects = await query('SELECT id, title FROM projects WHERE id = ?', [projectId])
      if (projects.length === 0) throw new NotFoundError('Projet introuvable')

      const result = await query(
        'INSERT INTO supervision_evaluations (project_id, evaluator_id, score, comments) VALUES (?, ?, ?, ?)',
        [projectId, req.user.id, score, comments ?? null]
      )

      const members = await query('SELECT user_id FROM project_members WHERE project_id = ?', [projectId])
      for (const m of members) {
        if (m.user_id !== req.user.id) {
          await createNotification({
            userId: m.user_id,
            type: 'SYSTEM',
            title: 'Nouvelle évaluation PFE',
            message: `Le projet « ${projects[0].title} » a reçu une évaluation (${score}/20).`,
          })
        }
      }

      const [created] = await query(
        `SELECT se.*, p.title AS project_title,
                u.first_name AS evaluator_first_name, u.last_name AS evaluator_last_name
         FROM supervision_evaluations se
         JOIN projects p ON p.id = se.project_id
         LEFT JOIN users u ON u.id = se.evaluator_id
         WHERE se.id = ?`,
        [result.insertId]
      )
      return res.status(201).json(mapEvaluation(created))
    } catch (err) {
      return next(err)
    }
  }
)

export default router
