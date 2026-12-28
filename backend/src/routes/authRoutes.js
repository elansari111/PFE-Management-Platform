import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'
import { Router } from 'express'
import bcrypt from 'bcryptjs'
import { query } from '../config/db.js'
import { env } from '../config/env.js'
import { verifyGoogleIdToken } from '../config/firebase.js'
import { authenticateJWT, signToken } from '../middleware/auth.js'
import { createAuthRateLimiter, enforcePersistentRateLimit } from '../middleware/rateLimit.js'
import { validateBody } from '../middleware/validate.js'
import {
  changePasswordSchema,
  forgotPasswordSchema,
  googleAuthSchema,
  loginSchema,
  registerSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  updateProfileSchema,
  verifyEmailSchema,
} from '../schemas/index.js'
import {
  AppError,
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from '../utils/errors.js'
import {
  sendPasswordChangedConfirmation,
  sendPasswordReset,
  sendVerificationOtpEmail,
} from '../services/mailService.js'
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
    emailVerified: row.email_verified === undefined ? true : Boolean(row.email_verified),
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

export function maskEmail(email) {
  const [local, domain] = String(email || '').split('@')
  if (!local || !domain) return email
  if (local.length <= 2) return `${local[0] || '*'}***@${domain}`
  return `${local.slice(0, 2)}${'*'.repeat(Math.min(4, local.length - 2))}@${domain}`
}

function computeOtpHash(email, otp) {
  return createHmac('sha256', env.email.otpSecret)
    .update(`${email.toLowerCase()}:${otp}`)
    .digest('hex')
}

function safeHexEqual(a, b) {
  if (!a || !b || a.length !== b.length) return false
  try {
    return timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'))
  } catch {
    return false
  }
}

const hashToken = (token) => createHash('sha256').update(token).digest('hex')

router.post('/register', authRateLimiter, validateBody(registerSchema), async (req, res, next) => {
  try {
    const { firstName, lastName, email, password } = req.body
    const normalizedEmail = email.toLowerCase()
    const clientIp = req.ip || req.socket?.remoteAddress || 'unknown'

    await enforcePersistentRateLimit('register-ip', clientIp, { windowSeconds: 900, max: 15 })
    await enforcePersistentRateLimit('register-email', normalizedEmail, {
      windowSeconds: 900,
      max: 8,
    })

    const existing = await query('SELECT id FROM users WHERE email = ?', [normalizedEmail])
    if (existing.length > 0) {
      throw new ConflictError('Un compte avec cet email existe déjà')
    }

    const pendingRows = await query(
      'SELECT id, last_sent_at FROM email_verifications WHERE email = ? AND consumed_at IS NULL',
      [normalizedEmail]
    )

    if (pendingRows.length > 0) {
      const elapsedSec = Math.floor(
        (Date.now() - new Date(pendingRows[0].last_sent_at).getTime()) / 1000
      )
      if (elapsedSec < env.email.resendCooldownSeconds) {
        const waitSec = Math.max(1, env.email.resendCooldownSeconds - elapsedSec)
        throw new AppError(
          429,
          `Un code de vérification a déjà été envoyé. Patientez ${waitSec}s avant d’en demander un nouveau.`
        )
      }
    }

    const hashedPassword = await bcrypt.hash(password, 10)
    const otp = String(randomInt(100000, 1000000))
    const otpHash = computeOtpHash(normalizedEmail, otp)
    const expiresMinutes = env.email.verificationExpiresMinutes

    await query(
      `INSERT INTO email_verifications
        (email, first_name, last_name, password_hash, otp_hash, expires_at, attempts, max_attempts, last_sent_at, consumed_at)
       VALUES (?, ?, ?, ?, ?, NOW() + INTERVAL ? MINUTE, 0, 5, NOW(), NULL)
       ON DUPLICATE KEY UPDATE
         first_name = VALUES(first_name),
         last_name = VALUES(last_name),
         password_hash = VALUES(password_hash),
         otp_hash = VALUES(otp_hash),
         expires_at = VALUES(expires_at),
         attempts = 0,
         max_attempts = 5,
         last_sent_at = NOW(),
         consumed_at = NULL`,
      [normalizedEmail, firstName, lastName, hashedPassword, otpHash, expiresMinutes]
    )

    await sendVerificationOtpEmail({
      to: normalizedEmail,
      firstName,
      otp,
    })

    return res.status(202).json({
      requiresVerification: true,
      email: normalizedEmail,
      maskedEmail: maskEmail(normalizedEmail),
      expiresInSeconds: expiresMinutes * 60,
      resendCooldownSeconds: env.email.resendCooldownSeconds,
      message: 'Un code de vérification à 6 chiffres a été envoyé à votre adresse e-mail.',
    })
  } catch (err) {
    return next(err)
  }
})

router.post(
  '/verify-email',
  authRateLimiter,
  validateBody(verifyEmailSchema),
  async (req, res, next) => {
    try {
      const { email, otp } = req.body
      const normalizedEmail = email.toLowerCase()
      const clientIp = req.ip || req.socket?.remoteAddress || 'unknown'

      await enforcePersistentRateLimit('verify-ip', clientIp, { windowSeconds: 900, max: 30 })
      await enforcePersistentRateLimit('verify-email', normalizedEmail, {
        windowSeconds: 900,
        max: 15,
      })

      const rows = await query(
        'SELECT * FROM email_verifications WHERE email = ? AND consumed_at IS NULL',
        [normalizedEmail]
      )
      if (rows.length === 0) {
        throw new BadRequestError(
          'Aucune inscription en attente pour cette adresse e-mail ou code déjà utilisé.'
        )
      }

      const challenge = rows[0]
      if (new Date(challenge.expires_at).getTime() <= Date.now()) {
        throw new BadRequestError('Ce code de vérification a expiré. Demandez un nouveau code.')
      }

      if (Number(challenge.attempts) >= Number(challenge.max_attempts)) {
        throw new AppError(
          429,
          'Nombre maximal de tentatives atteint pour ce code. Veuillez demander un nouveau code.'
        )
      }

      const expectedHash = computeOtpHash(normalizedEmail, otp)
      if (!safeHexEqual(expectedHash, challenge.otp_hash)) {
        await query('UPDATE email_verifications SET attempts = attempts + 1 WHERE id = ?', [
          challenge.id,
        ])
        const remaining = Math.max(0, Number(challenge.max_attempts) - Number(challenge.attempts) - 1)
        throw new BadRequestError(
          remaining > 0
            ? `Code de vérification incorrect. Il vous reste ${remaining} tentative(s).`
            : 'Code de vérification incorrect. Nombre maximal de tentatives atteint, demandez un nouveau code.'
        )
      }

      // Consommation atomique du code (protection contre les requêtes concurrentes)
      const claim = await query(
        `UPDATE email_verifications
         SET consumed_at = NOW()
         WHERE id = ? AND consumed_at IS NULL AND attempts < max_attempts AND expires_at > NOW()`,
        [challenge.id]
      )
      if (!claim?.affectedRows) {
        throw new ConflictError('Ce code a déjà été utilisé ou vient d’expirer.')
      }

      const existingUser = await query('SELECT id FROM users WHERE email = ?', [normalizedEmail])
      if (existingUser.length > 0) {
        throw new ConflictError('Un compte avec cet email existe déjà')
      }

      const result = await query(
        `INSERT INTO users
          (first_name, last_name, email, password, role, active, email_verified, email_verified_at, token_version)
         VALUES (?, ?, ?, ?, 'STUDENT', TRUE, TRUE, NOW(), 0)`,
        [challenge.first_name, challenge.last_name, normalizedEmail, challenge.password_hash]
      )

      const [user] = await query('SELECT * FROM users WHERE id = ?', [result.insertId])
      const token = signToken(user)
      logger.info(`Vérification email réussie : compte STUDENT activé userId=${user.id}`)

      return res.status(201).json({
        token,
        tokenType: 'Bearer',
        user: mapUserResponse(user),
      })
    } catch (err) {
      return next(err)
    }
  }
)

router.post(
  '/resend-verification',
  authRateLimiter,
  validateBody(resendVerificationSchema),
  async (req, res, next) => {
    try {
      const normalizedEmail = req.body.email.toLowerCase()
      const clientIp = req.ip || req.socket?.remoteAddress || 'unknown'

      await enforcePersistentRateLimit('resend-ip', clientIp, { windowSeconds: 900, max: 15 })
      await enforcePersistentRateLimit('resend-email', normalizedEmail, {
        windowSeconds: 900,
        max: 6,
      })

      const existingUser = await query('SELECT id FROM users WHERE email = ?', [normalizedEmail])
      if (existingUser.length > 0) {
        throw new ConflictError('Ce compte est déjà vérifié. Vous pouvez vous connecter.')
      }

      const rows = await query(
        'SELECT id, first_name, last_sent_at FROM email_verifications WHERE email = ? AND consumed_at IS NULL',
        [normalizedEmail]
      )
      if (rows.length === 0) {
        throw new NotFoundError('Aucune inscription en attente pour cette adresse e-mail.')
      }

      const pending = rows[0]
      const elapsedSec = Math.floor((Date.now() - new Date(pending.last_sent_at).getTime()) / 1000)
      if (elapsedSec < env.email.resendCooldownSeconds) {
        const waitSec = Math.max(1, env.email.resendCooldownSeconds - elapsedSec)
        throw new AppError(
          429,
          `Veuillez patienter ${waitSec} seconde(s) avant de demander un nouveau code.`
        )
      }

      const otp = String(randomInt(100000, 1000000))
      const otpHash = computeOtpHash(normalizedEmail, otp)
      const expiresMinutes = env.email.verificationExpiresMinutes

      // L'ancien code est invalidé par le remplacement de otp_hash et la remise à zéro des tentatives
      await query(
        `UPDATE email_verifications
         SET otp_hash = ?, expires_at = NOW() + INTERVAL ? MINUTE, attempts = 0, last_sent_at = NOW()
         WHERE id = ? AND consumed_at IS NULL`,
        [otpHash, expiresMinutes, pending.id]
      )

      await sendVerificationOtpEmail({
        to: normalizedEmail,
        firstName: pending.first_name,
        otp,
      })

      return res.status(200).json({
        email: normalizedEmail,
        maskedEmail: maskEmail(normalizedEmail),
        expiresInSeconds: expiresMinutes * 60,
        resendCooldownSeconds: env.email.resendCooldownSeconds,
        message: 'Un nouveau code de vérification a été envoyé à votre adresse e-mail.',
      })
    } catch (err) {
      return next(err)
    }
  }
)

router.post('/login', authRateLimiter, validateBody(loginSchema), async (req, res, next) => {
  try {
    const { email, password } = req.body
    const normalizedEmail = email.toLowerCase()

    const rows = await query('SELECT * FROM users WHERE email = ?', [normalizedEmail])
    if (rows.length === 0) {
      // Vérifier si l'utilisateur a une inscription en attente de vérification OTP
      const pending = await query(
        'SELECT id FROM email_verifications WHERE email = ? AND consumed_at IS NULL',
        [normalizedEmail]
      )
      if (pending.length > 0) {
        throw new ForbiddenError(
          'Votre adresse e-mail n’est pas encore vérifiée. Saisissez le code reçu par e-mail.'
        )
      }
      throw new UnauthorizedError('Email ou mot de passe incorrect')
    }

    const user = rows[0]
    if (!user.active) {
      throw new UnauthorizedError('Ce compte utilisateur est désactivé')
    }

    if (user.email_verified === 0 || user.email_verified === false) {
      throw new ForbiddenError(
        'Votre adresse e-mail n’est pas encore vérifiée. Veuillez la confirmer avant de vous connecter.'
      )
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

    // CAS 1 : Nouvel utilisateur Google -> création automatique en tant que STUDENT vérifié
    const { firstName, lastName } = splitGoogleName(googleUser.name, googleUser.email)
    let createdUser
    try {
      const result = await query(
        `INSERT INTO users
          (first_name, last_name, email, password, role, active, email_verified, email_verified_at, firebase_uid, avatar_url)
         VALUES (?, ?, ?, ?, ?, ?, TRUE, NOW(), ?, ?)`,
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

router.post(
  '/forgot-password',
  authRateLimiter,
  validateBody(forgotPasswordSchema),
  async (req, res, next) => {
    try {
      const email = req.body.email.toLowerCase()
      const clientIp = req.ip || req.socket?.remoteAddress || 'unknown'

      await enforcePersistentRateLimit('forgot-ip', clientIp, { windowSeconds: 900, max: 15 })

      const [user] = await query(
        'SELECT id, active, password, email_verified FROM users WHERE email = ?',
        [email]
      )
      // Les comptes exclusivement Google (password NULL) ou désactivés ne reçoivent pas de lien de reset local
      if (user?.active && user?.password && user.email_verified !== 0) {
        const recent = await query(
          'SELECT id FROM password_reset_tokens WHERE user_id = ? AND created_at > NOW() - INTERVAL 1 MINUTE',
          [user.id]
        )
        if (recent.length === 0) {
          // Invalider les anciens liens non utilisés
          await query(
            'UPDATE password_reset_tokens SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL',
            [user.id]
          )
          const token = randomBytes(32).toString('hex')
          await query(
            'INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES (?, ?, NOW() + INTERVAL ? MINUTE)',
            [user.id, hashToken(token), env.email.passwordResetExpiresMinutes]
          )
          await sendPasswordReset(email, token).catch((err) =>
            logger.error(`Envoi de l'email impossible : ${err.message}`)
          )
        }
      }

      // Réponse générique anti-énumération
      return res.status(200).json({
        message:
          'Si un compte correspond à cette adresse email, vous recevrez un lien de réinitialisation.',
      })
    } catch (err) {
      return next(err)
    }
  }
)

router.post(
  '/reset-password',
  authRateLimiter,
  validateBody(resetPasswordSchema),
  async (req, res, next) => {
    try {
      const { token, password } = req.body
      const clientIp = req.ip || req.socket?.remoteAddress || 'unknown'
      await enforcePersistentRateLimit('reset-ip', clientIp, { windowSeconds: 900, max: 20 })

      const [row] = await query(
        'SELECT id, user_id FROM password_reset_tokens WHERE token_hash = ? AND used_at IS NULL AND expires_at > NOW()',
        [hashToken(token)]
      )
      // La mise à jour conditionnelle empêche deux utilisations simultanées du lien
      const claim = row
        ? await query(
            'UPDATE password_reset_tokens SET used_at = NOW() WHERE id = ? AND used_at IS NULL',
            [row.id]
          )
        : null
      if (!claim?.affectedRows) {
        throw new BadRequestError('Lien de réinitialisation invalide ou expiré.')
      }

      const [user] = await query(
        'SELECT id, first_name, email, active, password FROM users WHERE id = ?',
        [row.user_id]
      )
      if (!user || !user.active || !user.password) {
        throw new BadRequestError('Ce compte ne peut pas être réinitialisé par mot de passe.')
      }

      const hashed = await bcrypt.hash(password, 10)
      // Incrémenter token_version invalide toutes les sessions JWT précédentes
      await query('UPDATE users SET password = ?, token_version = token_version + 1 WHERE id = ?', [
        hashed,
        row.user_id,
      ])
      await query(
        'UPDATE password_reset_tokens SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL',
        [row.user_id]
      )

      await sendPasswordChangedConfirmation({
        to: user.email,
        firstName: user.first_name,
      }).catch((err) =>
        logger.error(`Confirmation changement mot de passe non envoyée : ${err.message}`)
      )

      return res.status(204).send()
    } catch (err) {
      return next(err)
    }
  }
)

export default router
