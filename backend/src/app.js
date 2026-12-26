import express from 'express'
import cors from 'cors'
import client from 'prom-client'
import swaggerUi from 'swagger-ui-express'
import { env } from './config/env.js'
import { query } from './config/db.js'
import { openApiSpec } from './config/swagger.js'
import authRoutes from './routes/authRoutes.js'
import projectRoutes from './routes/projectRoutes.js'
import requestRoutes from './routes/requestRoutes.js'
import taskRoutes from './routes/taskRoutes.js'
import deliverableRoutes from './routes/deliverableRoutes.js'
import userRoutes from './routes/userRoutes.js'
import notificationRoutes from './routes/notificationRoutes.js'
import supervisionRoutes from './routes/supervisionRoutes.js'
import aiRoutes from './routes/aiRoutes.js'
import { errorHandler, NotFoundError } from './utils/errors.js'
import { logger } from './utils/logger.js'

const register = new client.Registry()
client.collectDefaultMetrics({ register, labels: { application: 'pfe-backend' } })

const httpRequestDuration = new client.Histogram({
  name: 'http_server_requests_seconds',
  help: 'Durée des requêtes HTTP en secondes',
  labelNames: ['method', 'route', 'status'],
  registers: [register],
})

export function createApp() {
  const app = express()

  app.use(
    cors({
      origin(origin, callback) {
        const isVercelOrigin =
          origin &&
          (/^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(origin) ||
            (process.env.VERCEL_URL && origin === `https://${process.env.VERCEL_URL}`))
        if (
          !origin ||
          env.corsAllowedOrigins.includes('*') ||
          env.corsAllowedOrigins.includes(origin) ||
          isVercelOrigin
        ) {
          return callback(null, true)
        }
        return callback(new Error('Origine CORS non autorisée'))
      },
      credentials: true,
    })
  )

  // Journal des requêtes HTTP (sans la query string ni les en-têtes)
  app.use((req, res, next) => {
    const start = Date.now()
    res.on('finish', () => {
      const url = req.originalUrl.split('?')[0]
      if (url.startsWith('/actuator')) return
      const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info'
      const user = req.user?.id ?? '-'
      logger[level](`${req.method} ${url} status=${res.statusCode} duree=${Date.now() - start}ms user=${user}`)
    })
    next()
  })

  app.use(express.json({ limit: '2mb' }))
  app.use(express.urlencoded({ extended: true }))

  // Prometheus HTTP duration tracking
  app.use((req, res, next) => {
    const end = httpRequestDuration.startTimer()
    res.on('finish', () => {
      end({
        method: req.method,
        route: req.route?.path || req.path,
        status: String(res.statusCode),
      })
    })
    next()
  })

  // Actuator endpoints
  app.get('/actuator/health', async (_req, res) => {
    try {
      await query('SELECT 1')
      return res.status(200).json({ status: 'UP' })
    } catch {
      return res.status(503).json({ status: 'DOWN' })
    }
  })

  app.get('/actuator/info', (_req, res) => {
    res.status(200).json({
      app: 'pfe-management-backend',
      runtime: 'node-express',
    })
  })

  app.get('/actuator/prometheus', async (_req, res, next) => {
    try {
      res.setHeader('Content-Type', register.contentType)
      res.status(200).send(await register.metrics())
    } catch (err) {
      next(err)
    }
  })

  // OpenAPI / Swagger
  app.get('/v3/api-docs', (_req, res) => {
    res.status(200).json(openApiSpec)
  })
  app.use('/swagger-ui.html', swaggerUi.serve, swaggerUi.setup(openApiSpec))
  app.use('/swagger-ui', swaggerUi.serve, swaggerUi.setup(openApiSpec))

  // API v1 Routes
  app.use('/api/v1/auth', authRoutes)
  app.use('/api/v1/projects', projectRoutes)
  app.use('/api/v1/requests', requestRoutes)
  app.use('/api/v1/tasks', taskRoutes)
  app.use('/api/v1/deliverables', deliverableRoutes)
  app.use('/api/v1/users', userRoutes)
  app.use('/api/v1/notifications', notificationRoutes)
  app.use('/api/v1/supervision', supervisionRoutes)
  app.use('/api/v1/ai', aiRoutes)

  // 404 fallback
  app.use((_req, _res, next) => {
    next(new NotFoundError('Route API introuvable'))
  })

  app.use(errorHandler)
  return app
}

export default createApp()
