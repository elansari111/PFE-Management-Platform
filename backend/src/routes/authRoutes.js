import { createHash, randomBytes } from 'node:crypto'
import { Router } from 'express'
import bcrypt from 'bcryptjs'
import { query } from '../config/db.js'
import { verifyGoogleIdToken } from '../config/firebase.js'
import { authenticateJWT, signToken } from '../middleware/auth.js'
import { createAuthRateLimiter } from '../middleware/rateLimit.js'
import { validateBody } from '../middleware/validate.js'
import {
  changePasswordSchema,
  forgotPasswordSchema,
  googleAuthSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  updateProfileSchema,
} from '../schemas/index.js'
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
  UnauthorizedError,
} from '../utils/errors.js'
import { sendPasswordReset } from '../services/mailService.js'
import { logger } from '../utils/logger.js'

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
    let byUid
    try {
      byUid = await query('SELECT * FROM users WHERE firebase_uid = ?', [googleUser.uid])
    } catch (err) {
      logger.error(`Google Auth - échec recherche MySQL par firebase_uid : ${err?.code || err?.message}`)
      throw err
    }

    if (byUid.length > 0) {
      const user = byUid[0]
      if (!user.active) {
        logger.warn(`Google Auth - compte désactivé userId=${user.id}`)
        throw new UnauthorizedError('Ce compte utilisateur est désactivé')
      }

      if (googleUser.picture && user.avatar_url !== googleUser.picture) {
        await query('UPDATE users SET avatar_url = ? WHERE id = ?', [googleUser.picture, user.id])
        user.avatar_url = googleUser.picture
      }

      const token = signToken(user)
      logger.info(`Google Auth - connexion réussie userId=${user.id} role=${user.role}`)
      return res.status(200).json({
        token,
        tokenType: 'Bearer',
        user: mapUserResponse(user),
      })
    }

    // CAS 3 & 4 : Email déjà utilisé par un compte classique (pas de liaison automatique)
    let byEmail
    try {
      byEmail = await query('SELECT * FROM users WHERE email = ?', [googleUser.email])
    } catch (err) {
      logger.error(`Google Auth - échec recherche MySQL par email : ${err?.code || err?.message}`)
      throw err
    }

    if (byEmail.length > 0) {
      const existingUser = byEmail[0]
      if (!existingUser.active) {
        logger.warn(`Google Auth - compte classique désactivé userId=${existingUser.id}`)
        throw new UnauthorizedError('Ce compte utilisateur est désactivé')
      }
      logger.warn(`Google Auth - conflit email compte classique existant userId=${existingUser.id}`)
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
        logger.error(`Google Auth - échec création utilisateur MySQL : ${err?.code || err?.message}`)
        throw err
      }
    }

    const token = signToken(createdUser)
    logger.info(`Google Auth - inscription STUDENT réussie userId=${createdUser.id}`)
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

const hashToken = (token) => createHash('sha256').update(token).digest('hex')

router.post('/forgot-password', validateBody(forgotPasswordSchema), async (req, res, next) => {
  try {
    const email = req.body.email.toLowerCase()
    const [user] = await query('SELECT id, active FROM users WHERE email = ?', [email])
    if (user?.active) {
      // Au plus un email par minute et par compte
      const recent = await query(
        'SELECT id FROM password_reset_tokens WHERE user_id = ? AND created_at > NOW() - INTERVAL 1 MINUTE',
        [user.id]
      )
      if (recent.length === 0) {
        const token = randomBytes(32).toString('hex')
        await query(
          'INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES (?, ?, NOW() + INTERVAL 30 MINUTE)',
          [user.id, hashToken(token)]
        )
        await sendPasswordReset(email, token).catch((err) =>
          logger.error(`Envoi de l'email impossible : ${err.message}`)
        )
      }
    }
    // Même réponse que le compte existe ou non
    return res.status(200).json({
      message: 'Si un compte existe avec cet email, un lien de réinitialisation a été envoyé.',
    })
  } catch (err) {
    return next(err)
  }
})

router.post('/reset-password', validateBody(resetPasswordSchema), async (req, res, next) => {
  try {
    const { token, password } = req.body
    const [row] = await query(
      'SELECT id, user_id FROM password_reset_tokens WHERE token_hash = ? AND used_at IS NULL AND expires_at > NOW()',
      [hashToken(token)]
    )
    // La mise à jour conditionnelle empêche deux utilisations simultanées du lien
    const claim = row
      ? await query('UPDATE password_reset_tokens SET used_at = NOW() WHERE id = ? AND used_at IS NULL', [row.id])
      : null
    if (!claim?.affectedRows) throw new BadRequestError('Lien invalide ou expiré')

    const hashed = await bcrypt.hash(password, 10)
    await query('UPDATE users SET password = ? WHERE id = ?', [hashed, row.user_id])
    await query('UPDATE password_reset_tokens SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL', [
      row.user_id,
    ])
    return res.status(204).send()
  } catch (err) {
    return next(err)
  }
})

export default router
