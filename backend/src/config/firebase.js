import fs from 'node:fs'
import { initializeApp, applicationDefault, cert, getApps, getApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { env } from './env.js'
import { AppError, UnauthorizedError } from '../utils/errors.js'
import { logger } from '../utils/logger.js'

let firebaseApp = null

function normalizePrivateKey(rawKey) {
  if (!rawKey) return ''
  let key = String(rawKey).trim()
  if (
    (key.startsWith('"') && key.endsWith('"')) ||
    (key.startsWith("'") && key.endsWith("'"))
  ) {
    key = key.slice(1, -1)
  }
  return key.replace(/\\n/g, '\n')
}

/**
 * Initialise Firebase Admin SDK une seule fois :
 * - Priorité aux variables d'environnement serveur (cert) pour Vercel / production.
 * - Repli sur applicationDefault() (GOOGLE_APPLICATION_CREDENTIALS / ADC) en local.
 */
export function getFirebaseApp() {
  if (firebaseApp) return firebaseApp
  if (getApps().length > 0) {
    firebaseApp = getApp()
    return firebaseApp
  }

  const projectId = String(env.firebase.projectId || '').trim()
  const clientEmail = String(env.firebase.clientEmail || '').trim()
  const privateKey = normalizePrivateKey(env.firebase.privateKey)
  const hasClientEmail = Boolean(clientEmail)
  const hasPrivateKey = Boolean(privateKey)

  if (hasClientEmail !== hasPrivateKey || ((hasClientEmail || hasPrivateKey) && !projectId)) {
    logger.error('Initialisation Firebase Admin impossible : credentials serveur incomplets.')
    throw new AppError(
      503,
      'Configuration Firebase Admin incomplète : FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL et FIREBASE_PRIVATE_KEY doivent être définis ensemble.'
    )
  }

  if (!projectId) {
    logger.error('Initialisation Firebase Admin impossible : FIREBASE_PROJECT_ID manquant.')
    throw new AppError(
      503,
      'Configuration Firebase manquante côté serveur (FIREBASE_PROJECT_ID).'
    )
  }

  if (hasClientEmail && hasPrivateKey) {
    try {
      firebaseApp = initializeApp({
        credential: cert({
          projectId,
          clientEmail,
          privateKey,
        }),
        projectId,
      })
      logger.info(`Firebase Admin initialisé via cert() pour le projet ${projectId}.`)
      return firebaseApp
    } catch (err) {
      logger.error(`Échec initialisation Firebase Admin via cert() : ${err?.code || err?.message}`)
      throw new AppError(
        503,
        'Impossible d’initialiser Firebase Admin SDK avec les credentials serveur fournis.'
      )
    }
  }

  const credPath = String(env.firebase.credentialsPath || '').trim()
  if (credPath && !fs.existsSync(credPath)) {
    logger.error('Initialisation Firebase Admin impossible : fichier credentials local introuvable.')
    throw new AppError(
      503,
      'Les identifiants Firebase Admin sont introuvables ou inaccessibles.'
    )
  }

  try {
    firebaseApp = initializeApp({
      credential: applicationDefault(),
      projectId,
    })
    logger.info(`Firebase Admin initialisé via applicationDefault() pour le projet ${projectId}.`)
    return firebaseApp
  } catch (err) {
    logger.error(
      `Échec initialisation Firebase Admin via applicationDefault() : ${err?.code || err?.message}`
    )
    throw new AppError(
      503,
      'Impossible d’initialiser Firebase Admin SDK. Vérifiez la configuration des credentials.'
    )
  }
}

export function getFirebaseAuth() {
  const app = getFirebaseApp()
  return getAuth(app)
}

export function resetFirebaseAppForTests() {
  firebaseApp = null
}

/**
 * Vérifie un Firebase ID Token issu d'une connexion Google.
 * Contrôle : signature, expiration, révocation, compte désactivé, projet, fournisseur google.com, email vérifié.
 */
export async function verifyGoogleIdToken(idToken) {
  let auth
  try {
    auth = getFirebaseAuth()
  } catch (err) {
    if (err instanceof AppError) throw err
    logger.error(`Erreur inattendue d'initialisation Firebase Admin : ${err?.code || err?.message}`)
    throw new AppError(503, 'Service d’authentification Google indisponible.')
  }

  let decoded
  try {
    // checkRevoked = true vérifie la révocation des tokens et les comptes désactivés
    decoded = await auth.verifyIdToken(idToken, true)
  } catch (err) {
    const code = err?.code || ''
    const msg = String(err?.message || '')
    logger.warn(`Échec vérification Firebase ID Token : code=${code || 'unknown'}`)

    if (code === 'auth/id-token-expired') {
      throw new UnauthorizedError('La session Google a expiré. Veuillez vous reconnecter.')
    }
    if (code === 'auth/id-token-revoked') {
      throw new UnauthorizedError('La session Google a été révoquée. Veuillez vous reconnecter.')
    }
    if (code === 'auth/user-disabled') {
      throw new UnauthorizedError('Ce compte Google est désactivé.')
    }
    if (
      code === 'app/invalid-credential' ||
      code === 'app/no-app' ||
      msg.includes('Could not load the default credentials') ||
      msg.includes('Could not refresh access token') ||
      msg.includes('Unable to detect a Project Id')
    ) {
      throw new AppError(503, 'Credentials Firebase Admin indisponibles ou invalides.')
    }
    throw new UnauthorizedError('Jeton Google invalide ou non reconnu.')
  }

  const expectedProjectId = String(env.firebase.projectId || '').trim()
  const expectedIssuer = `https://securetoken.google.com/${expectedProjectId}`
  if (expectedProjectId && (decoded.aud !== expectedProjectId || decoded.iss !== expectedIssuer)) {
    logger.warn('Jeton Firebase rejeté : aud/iss ne correspondent pas au projet configuré.')
    throw new UnauthorizedError('Jeton Firebase non émis pour cette application.')
  }

  const provider = decoded.firebase?.sign_in_provider
  if (provider !== 'google.com') {
    logger.warn(`Jeton Firebase rejeté : fournisseur non autorisé (${provider || 'none'}).`)
    throw new UnauthorizedError('Seule l’authentification via Google est acceptée sur cette route.')
  }

  if (!decoded.email || decoded.email_verified !== true) {
    logger.warn('Jeton Firebase rejeté : adresse email absente ou non vérifiée.')
    throw new UnauthorizedError('L’adresse e-mail Google doit être vérifiée pour continuer.')
  }

  return {
    uid: decoded.uid,
    email: decoded.email.toLowerCase(),
    emailVerified: decoded.email_verified,
    name: decoded.name || '',
    picture: decoded.picture || null,
    provider,
  }
}
