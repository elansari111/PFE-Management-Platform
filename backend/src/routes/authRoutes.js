import { Router } from 'express'
import bcrypt from 'bcryptjs'
import { query } from '../config/db.js'
import { authenticateJWT, signToken } from '../middleware/auth.js'
import { validateBody } from '../middleware/validate.js'
import {
  changePasswordSchema,
  loginSchema,
  registerSchema,
  updateProfileSchema,
} from '../schemas/index.js'
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
  UnauthorizedError,
} from '../utils/errors.js'

const router = Router()

export function mapUserResponse(row) {
  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    email: row.email,
    role: row.role,
    active: Boolean(row.active),
    createdAt: row.created_at,
  }
}

router.post('/register', validateBody(registerSchema), async (req, res, next) => {
  try {
    const { firstName, lastName, email, password } = req.body
    const normalizedEmail = email.toLowerCase()

    const existing = await query('SELECT id FROM users WHERE email = ?', [normalizedEmail])
    if (existing.length > 0) {
      throw new ConflictError('Un compte avec cet email existe déjà')
    }

    const hashedPassword = await bcrypt.hash(password, 10)
    const result = await query(
      'INSERT INTO users (first_name, last_name, email, password, role, active) VALUES (?, ?, ?, ?, ?, ?)',
      [firstName, lastName, normalizedEmail, hashedPassword, 'STUDENT', true]
    )

    const [user] = await query('SELECT * FROM users WHERE id = ?', [result.insertId])
    const token = signToken(user)

    return res.status(201).json({
      token,
      tokenType: 'Bearer',
      user: mapUserResponse(user),
    })
  } catch (err) {
    return next(err)
  }
})

router.post('/login', validateBody(loginSchema), async (req, res, next) => {
  try {
    const { email, password } = req.body
    const normalizedEmail = email.toLowerCase()

    const rows = await query('SELECT * FROM users WHERE email = ?', [normalizedEmail])
    if (rows.length === 0) {
      throw new UnauthorizedError('Email ou mot de passe incorrect')
    }

    const user = rows[0]
    if (!user.active) {
      throw new UnauthorizedError('Ce compte utilisateur est désactivé')
    }

    const isValid = await bcrypt.compare(password, user.password)
    if (!isValid) {
      throw new UnauthorizedError('Email ou mot de passe incorrect')
    }

    const token = signToken(user)
    return res.status(200).json({
      token,
      tokenType: 'Bearer',
      user: mapUserResponse(user),
    })
  } catch (err) {
    return next(err)
  }
})

router.get('/me', authenticateJWT, async (req, res, next) => {
  try {
    const rows = await query('SELECT * FROM users WHERE id = ?', [req.user.id])
    if (rows.length === 0) {
      throw new NotFoundError('Utilisateur introuvable')
    }
    return res.status(200).json(mapUserResponse(rows[0]))
  } catch (err) {
    return next(err)
  }
})

router.put('/me', authenticateJWT, validateBody(updateProfileSchema), async (req, res, next) => {
  try {
    const { firstName, lastName } = req.body
    await query('UPDATE users SET first_name = ?, last_name = ? WHERE id = ?', [
      firstName,
      lastName,
      req.user.id,
    ])
    const rows = await query('SELECT * FROM users WHERE id = ?', [req.user.id])
    if (rows.length === 0) {
      throw new NotFoundError('Utilisateur introuvable')
    }
    return res.status(200).json(mapUserResponse(rows[0]))
  } catch (err) {
    return next(err)
  }
})

router.put(
  '/me/password',
  authenticateJWT,
  validateBody(changePasswordSchema),
  async (req, res, next) => {
    try {
      const { currentPassword, newPassword } = req.body
      const rows = await query('SELECT * FROM users WHERE id = ?', [req.user.id])
      if (rows.length === 0) {
        throw new NotFoundError('Utilisateur introuvable')
      }

      const user = rows[0]
      const matches = await bcrypt.compare(currentPassword, user.password)
      if (!matches) {
        throw new BadRequestError('Le mot de passe actuel est incorrect')
      }

      const hashed = await bcrypt.hash(newPassword, 10)
      await query('UPDATE users SET password = ? WHERE id = ?', [hashed, req.user.id])
      return res.status(204).send()
    } catch (err) {
      return next(err)
    }
  }
)

export default router
