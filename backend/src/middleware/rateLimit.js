import { AppError } from '../utils/errors.js'

/**
 * Limitation simple en mémoire des tentatives d'authentification par IP.
 * Protège les routes /auth/* contre les attaques par force brute sans dépendance externe.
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
