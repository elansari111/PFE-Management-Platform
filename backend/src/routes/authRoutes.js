import { Router } from 'express'
import bcrypt from 'bcryptjs'
import { query } from '../config/db.js'
import { verifyGoogleIdToken } from '../config/firebase.js'
import { authenticateJWT, signToken } from '../middleware/auth.js'
import { createAuthRateLimiter } from '../middleware/rateLimit.js'
import { validateBody } from '../middleware/validate.js'
import {
  changePasswordSchema,
  googleAuthSchema,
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
const authRateLimiter = createAuthRateLimiter()

export function mapUserResponse(row) {
  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    email: row.email,
    role: row.role,
    active: Boolean(row.active),
    avatarUrl: row.avatar_url || null,
    hasGoogleLinked: Boolean(row.firebase_uid),
    hasPassword: Boolean(row.password),
    createdAt: row.created_at,
  }
}

function splitGoogleName(fullName, email) {
  const cleaned = String(fullName || '').trim().replace(/\s+/g, ' ')
  if (cleaned) {
    const parts = cleaned.split(' ')
    const firstName = parts[0].slice(0, 100)
    const lastName = (parts.slice(1).join(' ') || parts[0]).slice(0, 100)
    return { firstName, lastName }
  }
  const localPart = (email.split('@')[0] || 'Etudiant').slice(0, 100)
  return { firstName: localPart, lastName: 'Google' }
}

router.post('/register', authRateLimiter, validateBody(registerSchema), async (req, res, next) => {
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

router.post('/login', authRateLimiter, validateBody(loginSchema), async (req, res, next) => {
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

    if (!user.password) {
      throw new UnauthorizedError(
        'Ce compte utilise la connexion Google. Veuillez vous connecter avec Google.'
      )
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

router.post('/google', authRateLimiter, validateBody(googleAuthSchema), async (req, res, next) => {
  try {
    const { idToken } = req.body
    const googleUser = await verifyGoogleIdToken(idToken)

    // CAS 2 : Utilisateur Google déjà inscrit (identifié par firebase_uid)
    const byUid = await query('SELECT * FROM users WHERE firebase_uid = ?', [googleUser.uid])
    if (byUid.length > 0) {
      const user = byUid[0]
      if (!user.active) {
        throw new UnauthorizedError('Ce compte utilisateur est désactivé')
      }

      if (googleUser.picture && user.avatar_url !== googleUser.picture) {
        await query('UPDATE users SET avatar_url = ? WHERE id = ?', [googleUser.picture, user.id])
        user.avatar_url = googleUser.picture
      }

      const token = signToken(user)
      return res.status(200).json({
        token,
        tokenType: 'Bearer',
        user: mapUserResponse(user),
      })
    }

    // CAS 3 & 4 : Email déjà utilisé par un compte classique (pas de liaison automatique)
    const byEmail = await query('SELECT * FROM users WHERE email = ?', [googleUser.email])
    if (byEmail.length > 0) {
      const existingUser = byEmail[0]
      if (!existingUser.active) {
        throw new UnauthorizedError('Ce compte utilisateur est désactivé')
      }
      throw new ConflictError(
        'Un compte existe déjà avec cette adresse e-mail. Connectez-vous avec votre mot de passe puis associez votre compte Google depuis votre profil.'
      )
    }

    // CAS 1 : Nouvel utilisateur Google -> création automatique en tant que STUDENT uniquement
    const { firstName, lastName } = splitGoogleName(googleUser.name, googleUser.email)
    let createdUser
    try {
      const result = await query(
        'INSERT INTO users (first_name, last_name, email, password, role, active, firebase_uid, avatar_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [
          firstName,
          lastName,
          googleUser.email,
          null,
          'STUDENT',
          true,
          googleUser.uid,
          googleUser.picture,
        ]
      )
      const [inserted] = await query('SELECT * FROM users WHERE id = ?', [result.insertId])
      createdUser = inserted
    } catch (err) {
      if (err?.code === 'ER_DUP_ENTRY') {
        const retryUid = await query('SELECT * FROM users WHERE firebase_uid = ?', [googleUser.uid])
        if (retryUid.length > 0) {
          createdUser = retryUid[0]
          if (!createdUser.active) {
            throw new UnauthorizedError('Ce compte utilisateur est désactivé')
          }
        } else {
          throw new ConflictError(
            'Un compte existe déjà avec cette adresse e-mail. Connectez-vous avec votre mot de passe puis associez votre compte Google depuis votre profil.'
          )
        }
      } else {
        throw err
      }
    }

    const token = signToken(createdUser)
    return res.status(200).json({
      token,
      tokenType: 'Bearer',
      user: mapUserResponse(createdUser),
    })
  } catch (err) {
    return next(err)
  }
})

router.post(
  '/google/link',
  authenticateJWT,
  validateBody(googleAuthSchema),
  async (req, res, next) => {
    try {
      const { idToken } = req.body
      const googleUser = await verifyGoogleIdToken(idToken)

      const rows = await query('SELECT * FROM users WHERE id = ?', [req.user.id])
      if (rows.length === 0) {
        throw new NotFoundError('Utilisateur introuvable')
      }

      const currentUser = rows[0]
      if (!currentUser.active) {
        throw new UnauthorizedError('Ce compte utilisateur est désactivé')
      }

      if (googleUser.email !== currentUser.email.toLowerCase()) {
        throw new BadRequestError(
          'L’adresse e-mail du compte Google doit correspondre à celle de votre compte.'
        )
      }

      const uidInUse = await query('SELECT id FROM users WHERE firebase_uid = ? AND id != ?', [
        googleUser.uid,
        currentUser.id,
      ])
      if (uidInUse.length > 0) {
        throw new ConflictError('Ce compte Google est déjà associé à un autre utilisateur.')
      }

      await query(
        'UPDATE users SET firebase_uid = ?, avatar_url = COALESCE(avatar_url, ?) WHERE id = ?',
        [googleUser.uid, googleUser.picture, currentUser.id]
      )

      const [updated] = await query('SELECT * FROM users WHERE id = ?', [currentUser.id])
      return res.status(200).json(mapUserResponse(updated))
    } catch (err) {
      return next(err)
    }
  }
)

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
      if (!user.password) {
        throw new BadRequestError(
          'Ce compte utilise exclusivement la connexion Google et ne possède pas de mot de passe actuel.'
        )
      }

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
