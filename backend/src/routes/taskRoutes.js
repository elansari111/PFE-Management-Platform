import { Router } from 'express'
import { query } from '../config/db.js'
import { authenticateJWT, authorizeRoles } from '../middleware/auth.js'
import { validateBody } from '../middleware/validate.js'
import { taskCreateSchema, taskStatusSchema, taskUpdateSchema } from '../schemas/index.js'
import { assertProjectAccess, isStudent, MEMBER_PROJECTS } from '../services/accessService.js'
import { notifyTaskAssigned } from '../services/notificationService.js'
import { NotFoundError } from '../utils/errors.js'
import { buildPageResponse, parsePagination } from '../utils/pagination.js'

const router = Router()

function formatDate(val) {
  if (!val) return null
  if (val instanceof Date) return val.toISOString().slice(0, 10)
  return String(val).slice(0, 10)
}

function mapTaskResponse(row) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    status: row.status,
    priority: row.priority,
    dueDate: formatDate(row.due_date),
    projectId: row.project_id,
    projectTitle: row.project_title,
    assignedTo: row.assigned_to
      ? {
          id: row.assigned_to,
          fullName: `${row.assignee_first_name} ${row.assignee_last_name}`.trim(),
        }
      : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

const TASK_SELECT = `
  SELECT t.*, p.title AS project_title,
         u.first_name AS assignee_first_name, u.last_name AS assignee_last_name
  FROM tasks t
  JOIN projects p ON p.id = t.project_id
  LEFT JOIN users u ON u.id = t.assigned_to
`

router.get('/', authenticateJWT, async (req, res, next) => {
  try {
    const { page, size, offset, sortBy, direction } = parsePagination(req.query, 'tasks')
    const conditions = []
    const params = []

    if (req.query.projectId) {
      conditions.push('t.project_id = ?')
      params.push(Number(req.query.projectId))
    }
    if (req.query.status) {
      conditions.push('t.status = ?')
      params.push(req.query.status)
    }
    if (req.query.assigneeId) {
      conditions.push('t.assigned_to = ?')
      params.push(Number(req.query.assigneeId))
    }

    if (isStudent(req.user)) {
      conditions.push(`(t.assigned_to = ? OR t.project_id IN (${MEMBER_PROJECTS}))`)
      params.push(req.user.id, req.user.id)
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''
    const countRows = await query(`SELECT COUNT(*) AS total FROM tasks t ${whereClause}`, params)
    const total = countRows[0].total

    const rows = await query(
      `${TASK_SELECT} ${whereClause} ORDER BY ${sortBy} ${direction} LIMIT ? OFFSET ?`,
      [...params, size, offset]
    )

    return res.status(200).json(buildPageResponse(rows.map(mapTaskResponse), page, size, total))
  } catch (err) {
    return next(err)
  }
})

router.get('/:id', authenticateJWT, async (req, res, next) => {
  try {
    const id = Number(req.params.id)
    const rows = await query(`${TASK_SELECT} WHERE t.id = ?`, [id])
    if (rows.length === 0) throw new NotFoundError('Tâche introuvable')
    if (rows[0].assigned_to !== req.user.id) await assertProjectAccess(req.user, rows[0].project_id)
    return res.status(200).json(mapTaskResponse(rows[0]))
  } catch (err) {
    return next(err)
  }
})

router.post(
  '/',
  authenticateJWT,
  authorizeRoles('ADMIN', 'SUPERVISOR'),
  validateBody(taskCreateSchema),
  async (req, res, next) => {
    try {
      const { title, description, status, priority, dueDate, projectId, assignedToId } = req.body

      const projects = await query('SELECT id, title FROM projects WHERE id = ?', [projectId])
      if (projects.length === 0) throw new NotFoundError('Projet introuvable')

      if (assignedToId) {
        const users = await query('SELECT id FROM users WHERE id = ?', [assignedToId])
        if (users.length === 0) throw new NotFoundError('Utilisateur assigné introuvable')
      }

      const result = await query(
        `INSERT INTO tasks (title, description, status, priority, due_date, project_id, assigned_to)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          title,
          description ?? null,
          status,
          priority,
          dueDate ?? null,
          projectId,
          assignedToId ?? null,
        ]
      )

      if (assignedToId) {
        await notifyTaskAssigned(assignedToId, title, projects[0].title)
      }

      const [created] = await query(`${TASK_SELECT} WHERE t.id = ?`, [result.insertId])
      return res.status(201).json(mapTaskResponse(created))
    } catch (err) {
      return next(err)
    }
  }
)

router.put(
  '/:id',
  authenticateJWT,
  authorizeRoles('ADMIN', 'SUPERVISOR'),
  validateBody(taskUpdateSchema),
  async (req, res, next) => {
    try {
      const id = Number(req.params.id)
      const { title, description, status, priority, dueDate, assignedToId } = req.body

      const existingRows = await query(`${TASK_SELECT} WHERE t.id = ?`, [id])
      if (existingRows.length === 0) throw new NotFoundError('Tâche introuvable')
      const prev = existingRows[0]

      if (assignedToId) {
        const users = await query('SELECT id FROM users WHERE id = ?', [assignedToId])
        if (users.length === 0) throw new NotFoundError('Utilisateur assigné introuvable')
      }

      await query(
        `UPDATE tasks SET title = ?, description = ?, status = ?, priority = ?, due_date = ?, assigned_to = ?
         WHERE id = ?`,
        [title, description ?? null, status, priority, dueDate ?? null, assignedToId ?? null, id]
      )

      if (assignedToId && assignedToId !== prev.assigned_to) {
        await notifyTaskAssigned(assignedToId, title, prev.project_title)
      }

      const [updated] = await query(`${TASK_SELECT} WHERE t.id = ?`, [id])
      return res.status(200).json(mapTaskResponse(updated))
    } catch (err) {
      return next(err)
    }
  }
)

router.patch(
  '/:id/status',
  authenticateJWT,
  validateBody(taskStatusSchema),
  async (req, res, next) => {
    try {
      const id = Number(req.params.id)
      const existing = await query('SELECT project_id, assigned_to FROM tasks WHERE id = ?', [id])
      if (existing.length === 0) throw new NotFoundError('Tâche introuvable')
      if (existing[0].assigned_to !== req.user.id) {
        await assertProjectAccess(req.user, existing[0].project_id)
      }

      await query('UPDATE tasks SET status = ? WHERE id = ?', [req.body.status, id])
      const [updated] = await query(`${TASK_SELECT} WHERE t.id = ?`, [id])
      return res.status(200).json(mapTaskResponse(updated))
    } catch (err) {
      return next(err)
    }
  }
)

router.delete(
  '/:id',
  authenticateJWT,
  authorizeRoles('ADMIN', 'SUPERVISOR'),
  async (req, res, next) => {
    try {
      const id = Number(req.params.id)
      const result = await query('DELETE FROM tasks WHERE id = ?', [id])
      if (result.affectedRows === 0) throw new NotFoundError('Tâche introuvable')
      return res.status(204).send()
    } catch (err) {
      return next(err)
    }
  }
)

export default router
