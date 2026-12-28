import jwt from 'jsonwebtoken'
import { env } from '../config/env.js'
import { query } from '../config/db.js'
import { ForbiddenError, UnauthorizedError } from '../utils/errors.js'

export function signToken(user) {
  return jwt.sign(
    {
      sub: user.email,
      userId: user.id,
      role: user.role,
      tokenVersion: Number(user.token_version ?? 0),
    },
    env.jwt.secret,
    { expiresIn: Math.floor(env.jwt.expirationMs / 1000) }
  )
}

export async function authenticateJWT(req, _res, next) {
  const authHeader = req.headers.authorization
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(new UnauthorizedError('Token JWT manquant ou invalide'))
  }

  const token = authHeader.slice(7).trim()
  try {
    const payload = jwt.verify(token, env.jwt.secret)

    // En production / développement, vérifier que la session n'a pas été révoquée (token_version) ni le compte désactivé
    if (process.env.NODE_ENV !== 'test') {
      const rows = await query('SELECT active, token_version FROM users WHERE id = ?', [
        payload.userId,
      ])
      if (rows.length === 0 || !rows[0].active) {
        return next(new UnauthorizedError('Session invalide ou compte désactivé'))
      }
      const dbTokenVersion = Number(rows[0].token_version ?? 0)
      const jwtTokenVersion = Number(payload.tokenVersion ?? 0)
      if (dbTokenVersion !== jwtTokenVersion) {
        return next(new UnauthorizedError('Session expirée suite à une modification de sécurité'))
      }
    }

    req.user = {
      id: payload.userId,
      email: payload.sub,
      role: payload.role,
    }
    return next()
  } catch {
    return next(new UnauthorizedError('Token JWT expiré ou invalide'))
  }
}

export function authorizeRoles(...roles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new UnauthorizedError('Authentification requise'))
    }
    if (!roles.includes(req.user.role)) {
      return next(new ForbiddenError('Vous n’avez pas les droits nécessaires pour cette action'))
    }
    return next()
  }
}
