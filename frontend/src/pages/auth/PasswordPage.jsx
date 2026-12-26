import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import apiClient from '../../services/apiClient'
import { Brand, Theme } from '../../components/Brand'
import Scene from '../../components/Scene'

export function PasswordPage({ reset = false }) {
  const token = useLocation().hash.slice(1)
  const [value, setValue] = useState('')
  const [confirm, setConfirm] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setError('')
    if (reset && value !== confirm) return setError('Les mots de passe ne correspondent pas.')
    setLoading(true)
    try {
      if (reset) {
        await apiClient.post('/auth/reset-password', { token, password: value })
        setMessage('Mot de passe modifié. Vous pouvez vous connecter.')
      } else {
        const res = await apiClient.post('/auth/forgot-password', { email: value.trim() })
        setMessage(res.data.message)
      }
    } catch (err) {
      setError(err.message || 'Impossible de contacter le serveur.')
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
      <form onSubmit={submit}>
        <h2>{reset ? 'Nouveau mot de passe' : 'Mot de passe oublié'}</h2>
        {message ? (
          <p role="status">{message}</p>
        ) : (
          <>
            <label htmlFor="value">{reset ? 'Nouveau mot de passe' : 'Adresse e-mail'}</label>
            <span className="entry">
              <input
                id="value"
                required
                type={reset ? 'password' : 'email'}
                minLength={reset ? 8 : undefined}
                value={value}
                onChange={(e) => setValue(e.target.value)}
              />
            </span>
            {reset && (
              <>
                <label htmlFor="confirm">Confirmer le mot de passe</label>
                <span className="entry">
                  <input
                    id="confirm"
                    required
                    type="password"
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                  />
                </span>
              </>
            )}
            {error && <div role="alert">{error}</div>}
            <button className="cta" disabled={loading}>
              {loading ? 'Envoi…' : reset ? 'Enregistrer' : 'Recevoir le lien'}
            </button>
          </>
        )}
        <Link to="/login">Retour à la connexion</Link>
      </form>
    </div>
  )
}

export default PasswordPage
