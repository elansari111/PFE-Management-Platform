import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { AlertCircle, CheckCircle2, Eye, EyeOff, Lock, Mail, Send } from 'lucide-react'
import apiClient from '../../services/apiClient'
import { Brand, Theme } from '../../components/Brand'
import Scene from '../../components/Scene'

export function PasswordPage({ reset = false }) {
  const token = useLocation().hash.slice(1).trim()
  const [value, setValue] = useState('')
  const [confirm, setConfirm] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [status, setStatus] = useState(() => (reset && !token ? 'invalid-link' : 'form'))
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setError('')
    if (reset) {
      if (value.length < 8) {
        return setError('Le mot de passe doit contenir au moins 8 caractères.')
      }
      if (value !== confirm) {
        return setError('Les mots de passe ne correspondent pas.')
      }
    }

    setLoading(true)
    try {
      if (reset) {
        await apiClient.post('/auth/reset-password', { token, password: value })
        setStatus('reset-success')
        setMessage('Votre mot de passe a été modifié avec succès.')
      } else {
        const res = await apiClient.post('/auth/forgot-password', { email: value.trim() })
        setStatus('email-sent')
        setMessage(
          res.data?.message ||
            'Si un compte correspond à cette adresse email, vous recevrez un lien de réinitialisation.',
        )
      }
    } catch (err) {
      const msg = err?.message || 'Impossible de contacter le serveur.'
      if (reset && (err?.status === 400 || msg.toLowerCase().includes('invalide') || msg.toLowerCase().includes('expiré'))) {
        setStatus('invalid-link')
        setError(msg)
      } else {
        setError(msg)
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="auth">
      <section>
        <Scene portrait />
        <Brand />
      </section>
      <Theme />

      {status === 'email-sent' && (
        <div className="auth-status-card" role="status" aria-live="polite">
          <div className="auth-envelope">
            <Send aria-hidden="true" />
          </div>
          <h2>E-mail de réinitialisation envoyé</h2>
          <p>{message}</p>
          <Link className="cta auth-cta-link" to="/login">
            Retour à la connexion
          </Link>
        </div>
      )}

      {status === 'reset-success' && (
        <div className="auth-status-card" role="status" aria-live="polite">
          <div className="auth-success-badge">
            <CheckCircle2 aria-hidden="true" />
          </div>
          <h2>Mot de passe modifié</h2>
          <p>{message}</p>
          <Link className="cta auth-cta-link" to="/login">
            Retour à la connexion
          </Link>
        </div>
      )}

      {status === 'invalid-link' && (
        <div className="auth-status-card" role="alert">
          <div className="auth-error-badge">
            <AlertCircle aria-hidden="true" />
          </div>
          <h2>Lien invalide ou expiré</h2>
          <p>
            {error ||
              'Ce lien de réinitialisation n’est plus valide ou a déjà été utilisé. Demandez un nouveau lien.'}
          </p>
          <Link className="cta auth-cta-link" to="/forgot-password">
            Demander un nouveau lien
          </Link>
          <Link className="auth-link-btn muted" to="/login">
            Retour à la connexion
          </Link>
        </div>
      )}

      {status === 'form' && (
        <form onSubmit={submit}>
          <h2>{reset ? 'Nouveau mot de passe' : 'Mot de passe oublié'}</h2>
          <p>
            {reset
              ? 'Choisis un nouveau mot de passe sécurisé d’au moins 8 caractères.'
              : 'Saisis ton adresse e-mail pour recevoir un lien de réinitialisation.'}
          </p>

          <div>
            <label htmlFor="value">{reset ? 'Nouveau mot de passe' : 'Adresse e-mail'}</label>
            <span className="entry">
              {reset ? <Lock /> : <Mail />}
              <input
                id="value"
                required
                type={reset ? (showPassword ? 'text' : 'password') : 'email'}
                placeholder={reset ? '8 caractères minimum' : 'etudiant@example.com'}
                minLength={reset ? 8 : undefined}
                autoComplete={reset ? 'new-password' : 'email'}
                value={value}
                onChange={(e) => setValue(e.target.value)}
              />
              {reset && (
                <button
                  type="button"
                  aria-label={(showPassword ? 'Masquer ' : 'Afficher ') + 'le nouveau mot de passe'}
                  onClick={() => setShowPassword((prev) => !prev)}
                >
                  {showPassword ? <EyeOff /> : <Eye />}
                </button>
              )}
            </span>
          </div>

          {reset && (
            <div>
              <label htmlFor="confirm">Confirmer le mot de passe</label>
              <span className="entry">
                <Lock />
                <input
                  id="confirm"
                  required
                  type={showConfirm ? 'text' : 'password'}
                  placeholder="Répète le mot de passe"
                  autoComplete="new-password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                />
                <button
                  type="button"
                  aria-label={(showConfirm ? 'Masquer ' : 'Afficher ') + 'la confirmation'}
                  onClick={() => setShowConfirm((prev) => !prev)}
                >
                  {showConfirm ? <EyeOff /> : <Eye />}
                </button>
              </span>
            </div>
          )}

          {error && (
            <div role="alert">
              <AlertCircle />
              {error}
            </div>
          )}

          <button className="cta" disabled={loading}>
            {loading ? (
              <span className="auth-btn-loading">
                <span className="google-btn-spinner" aria-hidden="true" />
                Envoi…
              </span>
            ) : reset ? (
              'Enregistrer le mot de passe'
            ) : (
              'Envoyer le lien'
            )}
          </button>

          <div className="switchMode">
            <Link to="/login">Retour à la connexion</Link>
          </div>
        </form>
      )}
    </div>
  )
}

export default PasswordPage
