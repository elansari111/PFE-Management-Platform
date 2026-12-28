import { closePool, runMigrations } from '../src/config/db.js'
import { logger } from '../src/utils/logger.js'

async function main() {
  try {
    await runMigrations()
    logger.info('Migrations SQL appliquées avec succès.')
  } catch (err) {
    logger.error(`Échec des migrations SQL : ${err?.code || err?.message}`)
    process.exitCode = 1
  } finally {
    await closePool()
  }
}

main()
