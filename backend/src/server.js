import { env } from './config/env.js'
import { closePool, runMigrations } from './config/db.js'
import { createApp } from './app.js'

async function start() {
  try {
    await runMigrations()
    console.log('Migrations SQL vérifiées avec succès.')
  } catch (err) {
    console.error('Échec de la connexion/migration MySQL au démarrage:', err.message)
    process.exit(1)
  }

  const app = createApp()
  const server = app.listen(env.port, () => {
    console.log(`Backend Express démarré sur http://localhost:${env.port}`)
  })

  const shutdown = async () => {
    console.log('Arrêt gracieux du serveur...')
    server.close(async () => {
      await closePool()
      process.exit(0)
    })
  }

  process.on('SIGTERM', shutdown)
  process.on('SIGINT', shutdown)
}

start()
