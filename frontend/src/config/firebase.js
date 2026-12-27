import { initializeApp, getApps, getApp } from 'firebase/app'
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  getIdToken,
  signOut,
} from 'firebase/auth'

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID,
}

export function isFirebaseConfigured() {
  return Boolean(
    firebaseConfig.apiKey &&
      firebaseConfig.authDomain &&
      firebaseConfig.projectId &&
      firebaseConfig.appId,
  )
}

function getFirebaseAuthInstance() {
  if (!isFirebaseConfigured()) {
    throw new Error('La configuration Firebase Web est incomplète.')
  }

  const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig)
  return getAuth(app)
}

export function mapFirebaseAuthError(error) {
  const code = error?.code || ''
  switch (code) {
    case 'auth/popup-closed-by-user':
      return 'La fenêtre de connexion Google a été fermée avant la fin.'
    case 'auth/cancelled-popup-request':
      return 'Une autre fenêtre de connexion Google est déjà ouverte.'
    case 'auth/popup-blocked':
      return 'La fenêtre Google a été bloquée par votre navigateur. Autorisez les fenêtres contextuelles pour continuer.'
    case 'auth/unauthorized-domain':
      return 'Ce domaine n’est pas autorisé dans la configuration Firebase Authentication.'
    case 'auth/network-request-failed':
      return 'Erreur réseau lors de la communication avec Google. Vérifiez votre connexion internet.'
    case 'auth/user-disabled':
      return 'Ce compte Google a été désactivé.'
    case 'auth/operation-not-allowed':
      return 'La connexion Google n’est pas activée sur ce projet Firebase.'
    case 'auth/invalid-api-key':
      return 'La configuration Firebase (clé API) est invalide.'
    default:
      return error?.message || 'Impossible de finaliser l’authentification Google.'
  }
}

/**
 * Ouvre la popup Google officielle, laisse l'utilisateur choisir son compte
 * et retourne le Firebase ID Token (sans demander de scopes supplémentaires).
 */
export async function signInWithGooglePopup() {
  try {
    const auth = getFirebaseAuthInstance()
    const provider = new GoogleAuthProvider()
    provider.setCustomParameters({ prompt: 'select_account' })

    const credential = await signInWithPopup(auth, provider)
    const idToken = await getIdToken(credential.user)
    return { idToken }
  } catch (error) {
    throw new Error(mapFirebaseAuthError(error))
  }
}

/**
 * Déconnecte la session Firebase Auth côté navigateur si initialisée.
 */
export async function signOutFirebase() {
  try {
    if (getApps().length === 0) return
    const auth = getAuth(getApp())
    await signOut(auth)
  } catch {
    // Ignorer si Firebase n'est pas initialisé ou déjà déconnecté
  }
}
