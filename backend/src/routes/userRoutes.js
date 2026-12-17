import { Router } from 'express'
import bcrypt from 'bcryptjs'
import { query } from '../config/db.js'
import { authenticateJWT, authorizeRoles } from '../middleware/auth.js'
import { validateBody } from '../middleware/validate.js'
import {
  userActiveUpdateSchema,
  userCreateSchema,
  userRoleUpdateSchema,
} from '../schemas/index.js'
import { ConflictError, NotFoundError } from '../utils/errors.js'
import { buildPageResponse, parsePagination } from '../utils/pagination.js'
import { mapUserResponse } from './authRoutes.js'

const router = Router()

router.get('/', authenticateJWT, authorizeRoles('ADMIN', 'SUPERVISOR'), async (req, res, next) => {
  try {
    const { page, size, offset, sortBy, direction } = parsePagination(req.query, 'users')
    const conditions = []
    const params = []

    if (req.query.role) {
      conditions.push('u.role = ?')
      params.push(req.query.role)
    }
    if (req.query.q && String(req.query.q).trim()) {
      const term = `%${String(req.query.q).trim()}%`
      conditions.push('(u.first_name LIKE ? OR u.last_name LIKE ? OR u.email LIKE ?)')
      params.push(term, term, term)
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''
    const countRows = await query(`SELECT COUNT(*) AS total FROM users u ${whereClause}`, params)
    const total = countRows[0].total

    const rows = await query(
      `SELECT u.* FROM users u ${whereClause} ORDER BY ${sortBy} ${direction} LIMIT ? OFFSET ?`,
      [...params, size, offset]
    )

    return res.status(200).json(buildPageResponse(rows.map(mapUserResponse), page, size, total))
  } catch (err) {
    return next(err)
  }
})

router.post('/', authenticateJWT, authorizeRoles('ADMIN'), validateBody(userCreateSchema), async (req, res, next) => {
  try {
    const { firstName, lastName, email, password, role } = req.body
    const normalizedEmail = email.toLowerCase()

    const existing = await query('SELECT id FROM users WHERE email = ?', [normalizedEmail])
    if (existing.length > 0) {
      throw new ConflictError('Un utilisateur avec cet email existe déjà')
    }

    const hashedPassword = await bcrypt.hash(password, 10)
    const result = await query(
      'INSERT INTO users (first_name, last_name, email, password, role, active) VALUES (?, ?, ?, ?, ?, ?)',
      [firstName, lastName, normalizedEmail, hashedPassword, role, true]
    )

    const [created] = await query('SELECT * FROM users WHERE id = ?', [result.insertId])
    return res.status(201).json(mapUserResponse(created))
  } catch (err) {
    return next(err)
  }
})

router.patch(
  '/:id/role',
  authenticateJWT,
  authorizeRoles('ADMIN'),
  validateBody(userRoleUpdateSchema),
  async (req, res, next) => {
    try {
      const id = Number(req.params.id)
      const existing = await query('SELECT * FROM users WHERE id = ?', [id])
      if (existing.length === 0) {
        throw new NotFoundError('Utilisateur introuvable')
      }

      await query('UPDATE users SET role = ? WHERE id = ?', [req.body.role, id])
      const [updated] = await query('SELECT * FROM users WHERE id = ?', [id])
      return res.status(200).json(mapUserResponse(updated))
    } catch (err) {
      return next(err)
    }
  }
)

router.patch(
  '/:id/active',
  authenticateJWT,
  authorizeRoles('ADMIN'),
  validateBody(userActiveUpdateSchema),
  async (req, res, next) => {
    try {
      const id = Number(req.params.id)
      const existing = await query('SELECT * FROM users WHERE id = ?', [id])
      if (existing.length === 0) {
        throw new NotFoundError('Utilisateur introuvable')
      }

      await query('UPDATE users SET active = ? WHERE id = ?', [req.body.active, id])
      const [updated] = await query('SELECT * FROM users WHERE id = ?', [id])
      return res.status(200).json(mapUserResponse(updated))
    } catch (err) {
      return next(err)
    }
  }
)

export default router
