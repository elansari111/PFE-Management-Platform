import 'dotenv/config'
import path from 'node:path'

function parseJdbcUrl(rawUrl) {
  if (!rawUrl) return {}
  // Supports jdbc:mysql://host:port/dbName?params
  const match = rawUrl.match(/^jdbc:mysql:\/\/([^:/]+)(?::(\d+))?\/([^?]+)(?:\?(.*))?/)
  if (!match) return {}
  const params = new URLSearchParams(match[4] || '')
  return {
    host: match[1],
    port: Number(match[2] || 3306),
    database: match[3],
    allowPublicKeyRetrieval: params.get('allowPublicKeyRetrieval') === 'true',
  }
}

const jdbc = parseJdbcUrl(process.env.DB_URL)

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 8080),
  db: {
    host: process.env.DB_HOST || jdbc.host || 'localhost',
    port: Number(process.env.DB_PORT || jdbc.port || 3306),
    database: process.env.DB_NAME || jdbc.database || 'pfe_management',
    user: process.env.DB_USERNAME || 'pfe_user',
    password: process.env.DB_PASSWORD || 'pfe_password',
    allowPublicKeyRetrieval:
      process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL !== undefined
        ? process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL === 'true'
        : Boolean(jdbc.allowPublicKeyRetrieval),
  },
  jwt: {
    secret: process.env.JWT_SECRET || 'dev-secret-key-change-me-in-production-minimum-32-chars',
    expirationMs: Number(process.env.JWT_EXPIRATION_MS || 86400000),
  },
  corsAllowedOrigins: (process.env.CORS_ALLOWED_ORIGINS || 'http://localhost:3000,http://localhost:5173')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
  uploadDir: path.resolve(process.env.UPLOAD_DIR || './uploads'),
  firebase: {
    projectId: process.env.FIREBASE_PROJECT_ID || '',
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL || '',
    privateKey: process.env.FIREBASE_PRIVATE_KEY || '',
    credentialsPath: process.env.GOOGLE_APPLICATION_CREDENTIALS || '',
  },
  ai: {
    provider: (process.env.AI_PROVIDER || 'groq').toLowerCase(),
    apiKey: process.env.AI_API_KEY || '',
    model: process.env.AI_MODEL || 'openai/gpt-oss-120b',
  },
}
