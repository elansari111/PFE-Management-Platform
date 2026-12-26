import { env } from './config/env.js'
import { closePool, runMigrations } from './config/db.js'
import { createApp } from './app.js'
import { logger } from './utils/logger.js'

async function start() {
  try {
    await runMigrations()
    logger.info('Migrations SQL vérifiées avec succès.')
  } catch (err) {
    logger.error(`Échec de la connexion/migration MySQL au démarrage: ${err.message}`)
    process.exit(1)
  }

  const app = createApp()
  const server = app.listen(env.port, () => {
    logger.info(`Backend Express démarré sur http://localhost:${env.port}`)
  })

  const shutdown = async () => {
    logger.info('Arrêt gracieux du serveur...')
    server.close(async () => {
      await closePool()
      process.exit(0)
    })
  }

  process.on('SIGTERM', shutdown)
  process.on('SIGINT', shutdown)
}

start()
