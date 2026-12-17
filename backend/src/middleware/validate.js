import { BadRequestError } from '../utils/errors.js'

export function validateBody(schema) {
  return (req, _res, next) => {
    const result = schema.safeParse(req.body)
    if (!result.success) {
      const errors = {}
      for (const issue of result.error.issues) {
        const key = issue.path.join('.') || 'body'
        errors[key] = issue.message
      }
      return next(new BadRequestError('Erreur de validation des données', errors))
    }
    req.body = result.data
    return next()
  }
}
