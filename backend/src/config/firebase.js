import fs from 'node:fs'
import { initializeApp, applicationDefault, getApps, getApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { env } from './env.js'
import { AppError, UnauthorizedError } from '../utils/errors.js'

let firebaseInitError = null
let firebaseApp = null

/**
 * Initialise Firebase Admin SDK une seule fois en utilisant applicationDefault()
 * (GOOGLE_APPLICATION_CREDENTIALS chargé au préalable via dotenv/env.js).
 */
export function getFirebaseApp() {
  if (firebaseApp) return firebaseApp
  if (getApps().length > 0) {
    firebaseApp = getApp()
    return firebaseApp
  }

  if (!env.firebase.projectId) {
    firebaseInitError = new AppError(
      503,
      'Configuration Firebase manquante côté serveur (FIREBASE_PROJECT_ID).'
    )
    throw firebaseInitError
  }

  const credPath = env.firebase.credentialsPath
  if (credPath && !fs.existsSync(credPath)) {
    firebaseInitError = new AppError(
      503,
      'Les identifiants Firebase Admin sont introuvables ou inaccessibles.'
    )
    throw firebaseInitError
  }

  try {
    firebaseApp = initializeApp({
      credential: applicationDefault(),
      projectId: env.firebase.projectId,
    })
    firebaseInitError = null
    return firebaseApp
  } catch {
    firebaseInitError = new AppError(
      503,
      'Impossible d’initialiser Firebase Admin SDK. Vérifiez la configuration des credentials.'
    )
    throw firebaseInitError
  }
}

export function getFirebaseAuth() {
  const app = getFirebaseApp()
  return getAuth(app)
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
    throw new AppError(503, 'Service d’authentification Google indisponible.')
  }

  let decoded
  try {
    // checkRevoked = true vérifie la révocation des tokens et les comptes désactivés
    decoded = await auth.verifyIdToken(idToken, true)
  } catch (err) {
    const code = err?.code || ''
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
      String(err?.message || '').includes('Could not load the default credentials')
    ) {
      throw new AppError(503, 'Credentials Firebase Admin indisponibles.')
    }
    throw new UnauthorizedError('Jeton Google invalide ou non reconnu.')
  }

  const expectedProjectId = env.firebase.projectId
  const expectedIssuer = `https://securetoken.google.com/${expectedProjectId}`
  if (expectedProjectId && (decoded.aud !== expectedProjectId || decoded.iss !== expectedIssuer)) {
    throw new UnauthorizedError('Jeton Firebase non émis pour cette application.')
  }

  const provider = decoded.firebase?.sign_in_provider
  if (provider !== 'google.com') {
    throw new UnauthorizedError('Seule l’authentification via Google est acceptée sur cette route.')
  }

  if (!decoded.email || decoded.email_verified !== true) {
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
