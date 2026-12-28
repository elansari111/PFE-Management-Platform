import { useState } from 'react'
import { useNavigate, useLocation, Link } from 'react-router-dom'
import {
  Eye,
  EyeOff,
  GraduationCap,
  Lock,
  Mail,
  User,
  AlertCircle,
  CheckCircle,
} from 'lucide-react'
import { useAuth } from '../../context'
import Scene from '../../components/Scene'
import { Brand, Theme } from '../../components/Brand'
import { GoogleAuthButton, EmailVerificationStep, maskEmailDisplay } from '../../components/auth'
import { Button, useToast } from '../../components/ui'

const PENDING_VERIFICATION_KEY = 'pfe_pending_verification'

function loadPendingVerification() {
  try {
    const raw = typeof window !== 'undefined' ? sessionStorage.getItem(PENDING_VERIFICATION_KEY) : null
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed?.email) return null
    const remainingSec = Math.max(0, Math.floor((parsed.expiresAt - Date.now()) / 1000))
    const resendSec = Math.max(0, Math.floor((parsed.resendAvailableAt - Date.now()) / 1000))
    return {
      email: parsed.email,
      maskedEmail: parsed.maskedEmail || maskEmailDisplay(parsed.email),
      expiresInSeconds: remainingSec,
      resendCooldownSeconds: resendSec,
    }
  } catch {
    return null
  }
}

function savePendingVerification(challenge) {
  try {
    if (typeof window === 'undefined') return
    if (!challenge) {
      sessionStorage.removeItem(PENDING_VERIFICATION_KEY)
      return
    }
    sessionStorage.setItem(
      PENDING_VERIFICATION_KEY,
      JSON.stringify({
        email: challenge.email,
        maskedEmail: challenge.maskedEmail,
        expiresAt: Date.now() + (challenge.expiresInSeconds || 600) * 1000,
        resendAvailableAt: Date.now() + (challenge.resendCooldownSeconds || 60) * 1000,
      }),
    )
  } catch {
    // Ignorer si sessionStorage est indisponible
  }
}

export function AuthPage() {
  const {
    login,
    register,
    verifyEmail,
    resendVerification,
    loginWithGoogle,
    isAuthenticated,
    user,
    logout,
  } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const toast = useToast()

  const [isLoginMode, setIsLoginMode] = useState(true)
  const [pendingChallenge, setPendingChallenge] = useState(() => loadPendingVerification())
  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    password: '',
  })
  const [isLoading, setIsLoading] = useState(false)
  const [isGoogleLoading, setIsGoogleLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState(null)

  const from = location.state?.from?.pathname || '/dashboard'
  const isBusy = isLoading || isGoogleLoading

  const handleSubmit = async (e, credentials = formData) => {
    e.preventDefault()
    if (!isLoginMode && confirm !== formData.password)
      return setErrorMessage('Les mots de passe ne correspondent pas.')
    setIsLoading(true)
    setErrorMessage(null)

    try {
      if (isLoginMode) {
        const loggedUser = await login(credentials.email.trim(), credentials.password)
        savePendingVerification(null)
        toast.success(
          'Connexion réussie',
          `Bienvenue, ${loggedUser.firstName} ${loggedUser.lastName} (${loggedUser.role})`,
        )
        navigate(from, { replace: true })
      } else {
        const result = await register({
          firstName: formData.firstName.trim(),
          lastName: formData.lastName.trim(),
          email: formData.email.trim(),
          password: formData.password,
        })

        if (result?.requiresVerification) {
          const challenge = {
            email: result.email,
            maskedEmail: result.maskedEmail,
            expiresInSeconds: result.expiresInSeconds ?? 600,
            resendCooldownSeconds: result.resendCooldownSeconds ?? 60,
          }
          savePendingVerification(challenge)
          setPendingChallenge(challenge)
          toast.success(
            'Code envoyé',
            'Consultez votre boîte mail pour vérifier votre adresse e-mail.',
          )
        } else {
          toast.success(
            'Compte créé avec succès',
            `Bienvenue ${result.firstName} ! Votre compte est activé avec le rôle ${result.role}.`,
          )
          navigate(from, { replace: true })
        }
      }
    } catch (err) {
      console.error('Erreur authentification:', err)
      if (isLoginMode && err?.status === 403 && String(err?.message || '').includes('vérifiée')) {
        const email = credentials.email.trim().toLowerCase()
        const challenge = {
          email,
          maskedEmail: maskEmailDisplay(email),
          expiresInSeconds: 600,
          resendCooldownSeconds: 0,
        }
        savePendingVerification(challenge)
        setPendingChallenge(challenge)
        return
      }
      setErrorMessage(
        err.message || 'Identifiants invalides ou impossible de contacter le serveur.',
      )
    } finally {
      setIsLoading(false)
    }
  }

  const handleVerifyOtp = async (otp) => {
    const verifiedUser = await verifyEmail(pendingChallenge.email, otp)
    savePendingVerification(null)
    toast.success(
      'Compte activé',
      `Bienvenue ${verifiedUser.firstName} ! Votre adresse e-mail est vérifiée.`,
    )
    setTimeout(() => {
      navigate(from, { replace: true })
    }, 650)
  }

  const handleResendOtp = async () => {
    const res = await resendVerification(pendingChallenge.email)
    const updated = {
      email: res.email || pendingChallenge.email,
      maskedEmail: res.maskedEmail || pendingChallenge.maskedEmail,
      expiresInSeconds: res.expiresInSeconds ?? 600,
      resendCooldownSeconds: res.resendCooldownSeconds ?? 60,
    }
    savePendingVerification(updated)
    setPendingChallenge(updated)
    return updated
  }

  const handleChangeEmail = () => {
    savePendingVerification(null)
    setPendingChallenge(null)
    setIsLoginMode(false)
    setErrorMessage(null)
  }

  const handleGoogleAuth = async () => {
    setIsGoogleLoading(true)
    setErrorMessage(null)

    try {
      const loggedUser = await loginWithGoogle()
      savePendingVerification(null)
      toast.success(
        'Connexion Google réussie',
        `Bienvenue, ${loggedUser.firstName} ${loggedUser.lastName} (${loggedUser.role})`,
      )
      navigate(from, { replace: true })
    } catch (err) {
      console.error('Erreur authentification Google:', err)
      setErrorMessage(
        err.message || 'Impossible de finaliser la connexion avec Google.',
      )
    } finally {
      setIsGoogleLoading(false)
    }
  }

  const [confirm, setConfirm] = useState('')
  const [visible, show] = useState({})
  function switchMode(isLogin) {
    setIsLoginMode(isLogin)
    setErrorMessage(null)
    setConfirm('')
    show({})
  }
  function field(name, label, Icon, placeholder, type = 'text') {
    const password = type === 'password'
    return (
      <div>
        <label htmlFor={name}>{label}</label>
        <span className="entry">
          <Icon />
          <input
            id={name}
            required
            name={name}
            type={visible[name] ? 'text' : type}
            placeholder={placeholder}
            minLength={password && !isLoginMode ? 8 : undefined}
            autoComplete={
              password
                ? isLoginMode
                  ? 'current-password'
                  : 'new-password'
                : { firstName: 'given-name', lastName: 'family-name', email: 'email' }[name]
            }
            value={name === 'confirm' ? confirm : formData[name]}
            onChange={(e) =>
              name === 'confirm'
                ? setConfirm(e.target.value)
                : setFormData({ ...formData, [name]: e.target.value })
            }
          />
          {password && (
            <button
              type="button"
              aria-label={(visible[name] ? 'Masquer ' : 'Afficher ') + label}
              onClick={() => show({ ...visible, [name]: !visible[name] })}
            >
              {visible[name] ? <EyeOff /> : <Eye />}
            </button>
          )}
        </span>
      </div>
    )
  }
  if (isAuthenticated && user) {
    return (
      <div className="max-w-md mx-auto my-12 p-6 bg-white rounded-2xl shadow-sm border border-slate-200 text-center space-y-4">
        <div className="w-12 h-12 mx-auto rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center">
          <CheckCircle className="w-6 h-6" />
        </div>
        <h2 className="text-xl font-bold text-slate-900">Session active</h2>
        <p className="text-sm text-slate-500">
          Vous êtes connecté en tant que{' '}
          <strong className="text-slate-800">
            {user.firstName} {user.lastName}
          </strong>{' '}
          ({user.email}).
        </p>
        <div className="flex gap-2 justify-center pt-2">
          <Button variant="primary" onClick={() => navigate('/dashboard')}>
            Aller au tableau de bord
          </Button>
          <Button variant="outline" onClick={logout}>
            Se déconnecter
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="auth">
      <section>
        <Scene portrait />
        <Brand />
        <div className="pitch">
          <div className="eyebrow">
            <GraduationCap /> Espace étudiant
          </div>
          <h1>
            Du premier croquis
            <br />à la soutenance.
          </h1>
          <p>Réunis tes projets, tes tâches et tes livrables dans un seul espace.</p>
        </div>
      </section>
      <Theme />
      {pendingChallenge ? (
        <EmailVerificationStep
          email={pendingChallenge.email}
          maskedEmail={pendingChallenge.maskedEmail}
          expiresInSeconds={pendingChallenge.expiresInSeconds}
          resendCooldownSeconds={pendingChallenge.resendCooldownSeconds}
          onVerify={handleVerifyOtp}
          onResend={handleResendOtp}
          onChangeEmail={handleChangeEmail}
        />
      ) : (
        <form onSubmit={handleSubmit}>
          <div className="tabs">
            {['Connexion', 'Inscription'].map((text, i) => (
              <button
                key={text}
                type="button"
                disabled={isBusy}
                aria-pressed={isLoginMode === !i}
                onClick={() => switchMode(!i)}
              >
                {text}
              </button>
            ))}
          </div>
          <h2>{isLoginMode ? 'Bon retour !' : 'Créer un compte étudiant'}</h2>
          <p>
            {isLoginMode
              ? 'Connecte-toi pour reprendre tes projets.'
              : 'Crée ton profil pour accéder à ton espace PFE.'}
          </p>
          {!isLoginMode && (
            <div className="names">
              {field('firstName', 'Prénom', User, 'Prénom')}
              {field('lastName', 'Nom', User, 'Nom')}
            </div>
          )}
          {field('email', 'Adresse e-mail', Mail, 'etudiant@example.com', 'email')}
          {field(
            'password',
            'Mot de passe',
            Lock,
            isLoginMode ? 'Ton mot de passe' : '8 caractères minimum',
            'password',
          )}
          {isLoginMode && <Link to="/forgot-password">Mot de passe oublié ?</Link>}
          {!isLoginMode &&
            field('confirm', 'Confirmer le mot de passe', Lock, 'Répète le mot de passe', 'password')}
          {errorMessage && (
            <div role="alert">
              <AlertCircle />
              {errorMessage}
            </div>
          )}
          <button className="cta" disabled={isBusy}>
            {isLoading ? 'Envoi…' : isLoginMode ? 'Se connecter' : 'Créer mon compte étudiant'}
          </button>
          <div className="auth-divider" aria-hidden="true">
            <span>OU</span>
          </div>
          <GoogleAuthButton
            onClick={handleGoogleAuth}
            isLoading={isGoogleLoading}
            disabled={isLoading}
          />
          {import.meta.env.DEV &&
            isLoginMode &&
            ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname) && (
              <fieldset className="quick-login" disabled={isBusy}>
                <legend>Connexion rapide</legend>
                {[
                  ['Étudiant', 'student'],
                  ['Encadrant', 'supervisor'],
                  ['Admin', 'admin'],
                ].map(([label, account]) => {
                  const email = account + '@pfe.local'
                  return (
                    <button
                      type="button"
                      key={account}
                      onClick={(event) => handleSubmit(event, { email, password: 'Password123!' })}
                    >
                      <span>
                        <strong>{label} : </strong>
                        {email}
                      </span>
                      <b data-role={account}>{account.toUpperCase()}</b>
                    </button>
                  )
                })}
              </fieldset>
            )}
          <div className="switchMode">
            {isLoginMode ? 'Pas encore de compte ? ' : 'Déjà inscrit ? '}
            <button type="button" disabled={isBusy} onClick={() => switchMode(!isLoginMode)}>
              {isLoginMode ? 'Créer un compte étudiant' : 'Se connecter'}
            </button>
          </div>
        </form>
      )}
    </div>
  )
}
export default AuthPage
