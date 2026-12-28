import { query } from '../config/db.js'
import { AppError } from '../utils/errors.js'

/**
 * Limitation simple en mémoire des tentatives d'authentification par IP.
 * Sert de pré-filtre rapide avant la vérification persistante en base.
 */
export function createAuthRateLimiter({ windowMs = 15 * 60 * 1000, max = 30 } = {}) {
  const hits = new Map()

  return (req, _res, next) => {
    if (process.env.NODE_ENV === 'test') {
      return next()
    }

    const now = Date.now()
    const key = req.ip || req.socket?.remoteAddress || 'unknown'
    const entry = hits.get(key)

    if (!entry || now > entry.resetAt) {
      hits.set(key, { count: 1, resetAt: now + windowMs })
      return next()
    }

    entry.count += 1
    if (entry.count > max) {
      return next(
        new AppError(
          429,
          'Trop de tentatives de connexion. Veuillez patienter quelques minutes avant de réessayer.'
        )
      )
    }

    return next()
  }
}

/**
 * Limitation persistante en base MySQL / TiDB, compatible avec plusieurs instances serverless Vercel.
 */
export async function enforcePersistentRateLimit(
  scope,
  identifier,
  { windowSeconds = 900, max = 10, message } = {}
) {
  if (process.env.NODE_ENV === 'test' || !identifier) {
    return
  }

  const rateKey = `${scope}:${String(identifier).toLowerCase()}`.slice(0, 191)
  await query(
    `INSERT INTO auth_rate_limits (rate_key, hits, reset_at)
     VALUES (?, 1, NOW() + INTERVAL ? SECOND)
     ON DUPLICATE KEY UPDATE
       hits = IF(reset_at <= NOW(), 1, hits + 1),
       reset_at = IF(reset_at <= NOW(), NOW() + INTERVAL ? SECOND, reset_at)`,
    [rateKey, windowSeconds, windowSeconds]
  )

  const rows = await query('SELECT hits FROM auth_rate_limits WHERE rate_key = ?', [rateKey])
  const hits = Number(rows?.[0]?.hits || 0)
  if (hits > max) {
    throw new AppError(
      429,
      message || 'Trop de tentatives. Veuillez patienter quelques minutes avant de réessayer.'
    )
  }
}
