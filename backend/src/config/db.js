import mysql from 'mysql2/promise'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { env } from './env.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

let pool = null

export function getPool() {
  if (!pool) {
    pool = mysql.createPool({
      host: env.db.host,
      port: env.db.port,
      user: env.db.user,
      password: env.db.password,
      database: env.db.database,
      ssl:
        process.env.DB_SSL === 'true' || env.db.host.includes('tidbcloud.com')
          ? { minVersion: 'TLSv1.2', rejectUnauthorized: true }
          : undefined,
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0,
      multipleStatements: true,
      timezone: 'Z',
      allowPublicKeyRetrieval: env.db.allowPublicKeyRetrieval,
    })
  }
  return pool
}

export async function query(sql, params = []) {
  const [rows] = await getPool().query(sql, params)
  return rows
}

/**
 * Exécute les migrations SQL si les tables n'existent pas encore (ou applique
 * de manière idempotente les migrations manquantes via une table schema_migrations).
 */
export async function runMigrations() {
  const db = getPool()
  const lockName = 'pfe_schema_migrations'
  const [lockRows] = await db.query('SELECT GET_LOCK(?, 30) AS acquired', [lockName])
  const acquired = Boolean(lockRows?.[0]?.acquired)
  if (!acquired) {
    throw new Error('Impossible d’acquérir le verrou de migration MySQL (timeout 30s).')
  }

  try {
    await db.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version VARCHAR(100) PRIMARY KEY,
        applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `)

    const migrationsDir = path.resolve(__dirname, '../../db/migrations')
    let files = []
    try {
      files = (await fs.readdir(migrationsDir))
        .filter((f) => f.endsWith('.sql'))
        .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
    } catch {
      return
    }

    const [appliedRows] = await db.query('SELECT version FROM schema_migrations')
    const applied = new Set(appliedRows.map((r) => r.version))

    for (const file of files) {
      if (applied.has(file)) continue
      const sql = await fs.readFile(path.join(migrationsDir, file), 'utf8')
      try {
        await db.query(sql)
      } catch (err) {
        // Ignore duplicate column / key errors when migrating an existing Flyway DB
        if (!['ER_DUP_FIELDNAME', 'ER_DUP_KEYNAME', 'ER_TABLE_EXISTS_ERROR'].includes(err.code)) {
          throw err
        }
      }
      await db.execute('INSERT IGNORE INTO schema_migrations (version) VALUES (?)', [file])
    }
  } finally {
    await db.query('SELECT RELEASE_LOCK(?)', [lockName]).catch(() => {})
  }
}

export async function closePool() {
  if (pool) {
    await pool.end()
    pool = null
  }
}
