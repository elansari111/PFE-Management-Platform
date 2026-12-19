import jwt from 'jsonwebtoken'
import { env } from '../config/env.js'
import { ForbiddenError, UnauthorizedError } from '../utils/errors.js'

export function signToken(user) {
  return jwt.sign(
    {
      sub: user.email,
      userId: user.id,
      role: user.role,
    },
    env.jwt.secret,
    { expiresIn: Math.floor(env.jwt.expirationMs / 1000) }
  )
}

export function authenticateJWT(req, _res, next) {
  const authHeader = req.headers.authorization
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(new UnauthorizedError('Token JWT manquant ou invalide'))
  }

  const token = authHeader.slice(7).trim()
  try {
    const payload = jwt.verify(token, env.jwt.secret)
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
