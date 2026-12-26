import { logger } from './logger.js'

export class AppError extends Error {
  constructor(status, message, errors = null) {
    super(message)
    this.status = status
    this.errors = errors
  }
}

export class BadRequestError extends AppError {
  constructor(message = 'Requête invalide', errors = null) {
    super(400, message, errors)
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentification requise') {
    super(401, message)
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Accès refusé') {
    super(403, message)
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Ressource introuvable') {
    super(404, message)
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Conflit avec une ressource existante') {
    super(409, message)
  }
}

export function errorHandler(err, _req, res, _next) {
  if (err instanceof AppError) {
    return res.status(err.status).json({
      status: err.status,
      message: err.message,
      timestamp: new Date().toISOString(),
      errors: err.errors || undefined,
    })
  }

  // Multer file size / upload errors
  if (err?.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({
      status: 400,
      message: 'Le fichier dépasse la taille maximale autorisée (20 Mo).',
      timestamp: new Date().toISOString(),
    })
  }

  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({
      status: 400,
      message: 'Corps JSON malformé.',
      timestamp: new Date().toISOString(),
    })
  }

  logger.error(`Erreur non gérée : ${String(err?.stack || err).replace(/\s*\n\s*/g, ' | ')}`)
  return res.status(500).json({
    status: 500,
    message: 'Une erreur interne est survenue.',
    timestamp: new Date().toISOString(),
  })
}
