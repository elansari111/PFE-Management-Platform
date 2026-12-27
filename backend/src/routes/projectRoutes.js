import { Router } from 'express'
import jwt from 'jsonwebtoken'
import { env } from '../config/env.js'
import { query } from '../config/db.js'
import { authenticateJWT, authorizeRoles } from '../middleware/auth.js'
import { validateBody } from '../middleware/validate.js'
import {
  projectCreateSchema,
  projectMemberSchema,
  projectUpdateSchema,
} from '../schemas/index.js'
import { assertStudentIsFree, createRequest } from '../services/requestService.js'
import { notifyProjectMemberAdded, notifyProjectStatusChanged } from '../services/notificationService.js'
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../utils/errors.js'
import { buildPageResponse, parsePagination } from '../utils/pagination.js'

const router = Router()

function formatDate(val) {
  if (!val) return null
  if (val instanceof Date) return val.toISOString().slice(0, 10)
  return String(val).slice(0, 10)
}

function mapProjectResponse(row) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    status: row.status,
    startDate: formatDate(row.start_date),
    endDate: formatDate(row.end_date),
    githubUrl: row.github_url || null,
    category: row.category || null,
    technologies: row.technologies || null,
    membersCount: Number(row.members_count || 0),
    tasksCount: Number(row.tasks_count || 0),
    doneTasksCount: Number(row.done_tasks_count || 0),
    deliverablesCount: Number(row.deliverables_count || 0),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

const PROJECT_SELECT = `
  SELECT p.*,
    (SELECT COUNT(*) FROM project_members pm WHERE pm.project_id = p.id) AS members_count,
    (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id) AS tasks_count,
    (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id AND t.status = 'DONE') AS done_tasks_count,
    (SELECT COUNT(*) FROM deliverables d WHERE d.project_id = p.id) AS deliverables_count
  FROM projects p
`

// --- Project Members sub-routes ---
router.get('/:projectId/members', authenticateJWT, async (req, res, next) => {
  try {
    const projectId = Number(req.params.projectId)
    const proj = await query('SELECT id FROM projects WHERE id = ?', [projectId])
    if (proj.length === 0) throw new NotFoundError('Projet introuvable')

    const rows = await query(
      `SELECT pm.user_id, pm.joined_at, u.first_name, u.last_name, u.email, u.role
       FROM project_members pm
       JOIN users u ON u.id = pm.user_id
       WHERE pm.project_id = ?
       ORDER BY pm.joined_at ASC`,
      [projectId]
    )

    return res.status(200).json(
      rows.map((r) => ({
        userId: r.user_id,
        firstName: r.first_name,
        lastName: r.last_name,
        email: r.email,
        role: r.role,
        joinedAt: r.joined_at,
      }))
    )
  } catch (err) {
    return next(err)
  }
})

router.post(
  '/:projectId/members',
  authenticateJWT,
  authorizeRoles('ADMIN', 'SUPERVISOR'),
  validateBody(projectMemberSchema),
  async (req, res, next) => {
    try {
      const projectId = Number(req.params.projectId)
      const { userId } = req.body

      const projects = await query('SELECT id, title FROM projects WHERE id = ?', [projectId])
      if (projects.length === 0) throw new NotFoundError('Projet introuvable')

      const users = await query('SELECT * FROM users WHERE id = ?', [userId])
      if (users.length === 0) throw new NotFoundError('Utilisateur introuvable')

      const existing = await query(
        'SELECT id FROM project_members WHERE project_id = ? AND user_id = ?',
        [projectId, userId]
      )
      if (existing.length > 0) {
        throw new ConflictError('Cet utilisateur est déjà membre du projet')
      }

      if (users[0].role === 'STUDENT') {
        const studentProjects = await query(
          'SELECT project_id FROM project_members WHERE user_id = ?',
          [userId]
        )
        if (studentProjects.length > 0) {
          throw new ConflictError('Un étudiant ne peut être inscrit qu’à un seul projet PFE')
        }
      }

      await query('INSERT INTO project_members (project_id, user_id) VALUES (?, ?)', [
        projectId,
        userId,
      ])

      await notifyProjectMemberAdded(userId, projects[0].title)

      const [member] = await query(
        `SELECT pm.user_id, pm.joined_at, u.first_name, u.last_name, u.email, u.role
         FROM project_members pm
         JOIN users u ON u.id = pm.user_id
         WHERE pm.project_id = ? AND pm.user_id = ?`,
        [projectId, userId]
      )

      return res.status(201).json({
        userId: member.user_id,
        firstName: member.first_name,
        lastName: member.last_name,
        email: member.email,
        role: member.role,
        joinedAt: member.joined_at,
      })
    } catch (err) {
      return next(err)
    }
  }
)

router.delete(
  '/:projectId/members/:userId',
  authenticateJWT,
  authorizeRoles('ADMIN', 'SUPERVISOR'),
  async (req, res, next) => {
    try {
      const projectId = Number(req.params.projectId)
      const userId = Number(req.params.userId)
      const result = await query(
        'DELETE FROM project_members WHERE project_id = ? AND user_id = ?',
        [projectId, userId]
      )
      if (result.affectedRows === 0) {
        throw new NotFoundError('Membre introuvable dans ce projet')
      }
      return res.status(204).send()
    } catch (err) {
      return next(err)
    }
  }
)

// Un étudiant demande à rejoindre un projet : un encadrant ou un admin décide
router.post('/:projectId/join', authenticateJWT, authorizeRoles('STUDENT'), async (req, res, next) => {
  try {
    const projectId = Number(req.params.projectId)
    const [project] = await query('SELECT id, title FROM projects WHERE id = ?', [projectId])
    if (!project) throw new NotFoundError('Projet introuvable')
    await assertStudentIsFree(req.user.id)
    return res.status(201).json(await createRequest(projectId, req.user.id, 'JOIN', project.title))
  } catch (err) {
    return next(err)
  }
})

// Un étudiant propose son propre sujet
router.post(
  '/propose',
  authenticateJWT,
  authorizeRoles('STUDENT'),
  validateBody(projectCreateSchema),
  async (req, res, next) => {
    try {
      const { title, description, startDate, endDate, githubUrl, category, technologies } = req.body
      if (startDate && endDate && startDate > endDate) {
        throw new BadRequestError('La date de fin doit être postérieure à la date de début')
      }
      await assertStudentIsFree(req.user.id)
      const dup = await query('SELECT id FROM projects WHERE title = ?', [title])
      if (dup.length > 0) throw new ConflictError('Un projet avec ce titre existe déjà')

      const result = await query(
        'INSERT INTO projects (title, description, status, start_date, end_date, github_url, category, technologies) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [title, description ?? null, 'PROPOSED', startDate ?? null, endDate ?? null, githubUrl || null, category || null, technologies || null]
      )
      await createRequest(result.insertId, req.user.id, 'PROPOSAL', title)
      const [created] = await query(`${PROJECT_SELECT} WHERE p.id = ?`, [result.insertId])
      return res.status(201).json(mapProjectResponse(created))
    } catch (err) {
      return next(err)
    }
  }
)

// Un étudiant corrige sa proposition refusée et la renvoie
router.put(
  '/:id/repropose',
  authenticateJWT,
  authorizeRoles('STUDENT'),
  validateBody(projectCreateSchema),
  async (req, res, next) => {
    try {
      const id = Number(req.params.id)
      const { title, description, startDate, endDate, githubUrl, category, technologies } = req.body
      if (startDate && endDate && startDate > endDate) {
        throw new BadRequestError('La date de fin doit être postérieure à la date de début')
      }
      const [last] = await query(
        "SELECT user_id, status FROM project_requests WHERE project_id = ? AND kind = 'PROPOSAL' ORDER BY id DESC LIMIT 1",
        [id]
      )
      if (!last || last.user_id !== req.user.id || last.status !== 'REJECTED') {
        throw new ForbiddenError('Seule votre proposition refusée peut être renvoyée')
      }
      await assertStudentIsFree(req.user.id)
      const dup = await query('SELECT id FROM projects WHERE title = ? AND id <> ?', [title, id])
      if (dup.length > 0) throw new ConflictError('Un projet avec ce titre existe déjà')

      await query(
        "UPDATE projects SET title = ?, description = ?, status = 'PROPOSED', start_date = ?, end_date = ?, github_url = ?, category = ?, technologies = ? WHERE id = ?",
        [title, description ?? null, startDate ?? null, endDate ?? null, githubUrl || null, category || null, technologies || null, id]
      )
      await createRequest(id, req.user.id, 'PROPOSAL', title)
      const [updated] = await query(`${PROJECT_SELECT} WHERE p.id = ?`, [id])
      return res.status(200).json(mapProjectResponse(updated))
    } catch (err) {
      return next(err)
    }
  }
)

// --- Projects CRUD ---
router.get('/', async (req, res, next) => {
  try {
    const { page, size, offset, sortBy, direction } = parsePagination(req.query, 'projects')
    const conditions = []
    const params = []

    // Si l'appelant est un STUDENT connecté qui a déjà choisi un projet, ne retourner que son projet
    const authHeader = req.headers.authorization
    if (authHeader && authHeader.startsWith('Bearer ')) {
      try {
        const payload = jwt.verify(authHeader.slice(7).trim(), env.jwt.secret)
        if (payload.role === 'STUDENT' && payload.userId) {
          const memberRows = await query(
            'SELECT project_id FROM project_members WHERE user_id = ?',
            [payload.userId]
          )
          if (memberRows.length > 0) {
            conditions.push('p.id = ?')
            params.push(memberRows[0].project_id)
          }
        }
      } catch {
        // Ignorer un token invalide sur route publique
      }
    }

    if (req.query.status) {
      conditions.push('p.status = ?')
      params.push(req.query.status)
    }

    for (const column of ['category', 'technologies']) {
      const value = String(req.query[column] || '').trim().slice(0, 100)
      if (value) {
        // Les caractères % et _ saisis sont cherchés tels quels
        conditions.push(`p.${column} LIKE ?`)
        params.push(`%${value.replace(/[\\%_]/g, '\\$&')}%`)
      }
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''
    const countRows = await query(`SELECT COUNT(*) AS total FROM projects p ${whereClause}`, params)
    const total = countRows[0].total

    const rows = await query(
      `${PROJECT_SELECT} ${whereClause} ORDER BY ${sortBy} ${direction} LIMIT ? OFFSET ?`,
      [...params, size, offset]
    )

    return res.status(200).json(buildPageResponse(rows.map(mapProjectResponse), page, size, total))
  } catch (err) {
    return next(err)
  }
})

router.get('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id)
    if (Number.isNaN(id)) throw new BadRequestError('Identifiant de projet invalide')
    const rows = await query(`${PROJECT_SELECT} WHERE p.id = ?`, [id])
    if (rows.length === 0) throw new NotFoundError('Projet introuvable')
    return res.status(200).json(mapProjectResponse(rows[0]))
  } catch (err) {
    return next(err)
  }
})

router.post(
  '/',
  authenticateJWT,
  authorizeRoles('ADMIN', 'SUPERVISOR'),
  validateBody(projectCreateSchema),
  async (req, res, next) => {
    try {
      const { title, description, status, startDate, endDate, githubUrl, category, technologies } = req.body
      if (startDate && endDate && startDate > endDate) {
        throw new BadRequestError('La date de fin doit être postérieure à la date de début')
      }

      const dup = await query('SELECT id FROM projects WHERE title = ?', [title])
      if (dup.length > 0) {
        throw new ConflictError('Un projet avec ce titre existe déjà')
      }

      const result = await query(
        'INSERT INTO projects (title, description, status, start_date, end_date, github_url, category, technologies) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [title, description ?? null, status, startDate ?? null, endDate ?? null, githubUrl || null, category || null, technologies || null]
      )
      const [created] = await query(`${PROJECT_SELECT} WHERE p.id = ?`, [result.insertId])
      return res.status(201).json(mapProjectResponse(created))
    } catch (err) {
      return next(err)
    }
  }
)

router.put(
  '/:id',
  authenticateJWT,
  authorizeRoles('ADMIN', 'SUPERVISOR'),
  validateBody(projectUpdateSchema),
  async (req, res, next) => {
    try {
      const id = Number(req.params.id)
      const { title, description, status, startDate, endDate, githubUrl, category, technologies } = req.body
      if (startDate && endDate && startDate > endDate) {
        throw new BadRequestError('La date de fin doit être postérieure à la date de début')
      }

      const existing = await query('SELECT id, status FROM projects WHERE id = ?', [id])
      if (existing.length === 0) throw new NotFoundError('Projet introuvable')

      const dup = await query('SELECT id FROM projects WHERE title = ? AND id <> ?', [title, id])
      if (dup.length > 0) {
        throw new ConflictError('Un autre projet avec ce titre existe déjà')
      }

      await query(
        'UPDATE projects SET title = ?, description = ?, status = ?, start_date = ?, end_date = ?, github_url = ?, category = ?, technologies = ? WHERE id = ?',
        [title, description ?? null, status, startDate ?? null, endDate ?? null, githubUrl || null, category || null, technologies || null, id]
      )
      if (status !== existing[0].status) {
        await notifyProjectStatusChanged(id, title, status, req.user.id)
      }
      const [updated] = await query(`${PROJECT_SELECT} WHERE p.id = ?`, [id])
      return res.status(200).json(mapProjectResponse(updated))
    } catch (err) {
      return next(err)
    }
  }
)

router.delete('/:id', authenticateJWT, authorizeRoles('ADMIN'), async (req, res, next) => {
  try {
    const id = Number(req.params.id)
    const result = await query('DELETE FROM projects WHERE id = ?', [id])
    if (result.affectedRows === 0) throw new NotFoundError('Projet introuvable')
    return res.status(204).send()
  } catch (err) {
    return next(err)
  }
})

export default router
