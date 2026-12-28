import { useEffect, useRef, useState } from 'react'
import { AlertCircle, CheckCircle2, Clock, Mail, RefreshCw, ArrowLeft } from 'lucide-react'

function formatTimer(seconds) {
  const safe = Math.max(0, Number(seconds) || 0)
  const mins = String(Math.floor(safe / 60)).padStart(2, '0')
  const secs = String(safe % 60).padStart(2, '0')
  return `${mins}:${secs}`
}

export function maskEmailDisplay(email) {
  const [local, domain] = String(email || '').split('@')
  if (!local || !domain) return email
  if (local.length <= 2) return `${local[0] || '*'}***@${domain}`
  return `${local.slice(0, 2)}${'*'.repeat(Math.min(4, local.length - 2))}@${domain}`
}

export function EmailVerificationStep({
  email,
  maskedEmail,
  expiresInSeconds = 600,
  resendCooldownSeconds = 60,
  onVerify,
  onResend,
  onChangeEmail,
}) {
  const [digits, setDigits] = useState(['', '', '', '', '', ''])
  const [expiresLeft, setExpiresLeft] = useState(expiresInSeconds)
  const [resendLeft, setResendLeft] = useState(resendCooldownSeconds)
  const [isVerifying, setIsVerifying] = useState(false)
  const [isResending, setIsResending] = useState(false)
  const [isSuccess, setIsSuccess] = useState(false)
  const [errorMessage, setErrorMessage] = useState(null)
  const [infoMessage, setInfoMessage] = useState(null)
  const inputRefs = useRef([])

  useEffect(() => {
    inputRefs.current[0]?.focus()
  }, [])

  useEffect(() => {
    const timer = setInterval(() => {
      setExpiresLeft((prev) => (prev > 0 ? prev - 1 : 0))
      setResendLeft((prev) => (prev > 0 ? prev - 1 : 0))
    }, 1000)
    return () => clearInterval(timer)
  }, [])

  const isExpired = expiresLeft <= 0
  const otpValue = digits.join('')

  const handleDigitChange = (index, rawValue) => {
    const cleaned = rawValue.replace(/\D/g, '')
    setErrorMessage(null)

    if (!cleaned) {
      const next = [...digits]
      next[index] = ''
      setDigits(next)
      return
    }

    // Support du collage ou de la saisie rapide multi-chiffres
    if (cleaned.length > 1) {
      const next = [...digits]
      for (let i = 0; i < 6 && index + i < 6; i += 1) {
        if (cleaned[i]) next[index + i] = cleaned[i]
      }
      setDigits(next)
      const focusIdx = Math.min(5, index + cleaned.length)
      inputRefs.current[focusIdx]?.focus()
      return
    }

    const next = [...digits]
    next[index] = cleaned
    setDigits(next)
    if (index < 5) {
      inputRefs.current[index + 1]?.focus()
    }
  }

  const handleKeyDown = (index, e) => {
    if (e.key === 'Backspace') {
      if (digits[index]) {
        const next = [...digits]
        next[index] = ''
        setDigits(next)
      } else if (index > 0) {
        const next = [...digits]
        next[index - 1] = ''
        setDigits(next)
        inputRefs.current[index - 1]?.focus()
      }
      e.preventDefault()
    } else if (e.key === 'ArrowLeft' && index > 0) {
      inputRefs.current[index - 1]?.focus()
    } else if (e.key === 'ArrowRight' && index < 5) {
      inputRefs.current[index + 1]?.focus()
    }
  }

  const handlePaste = (e) => {
    const pasted = (e.clipboardData?.getData('text') || '').replace(/\D/g, '').slice(0, 6)
    if (!pasted) return
    e.preventDefault()
    const next = ['', '', '', '', '', '']
    for (let i = 0; i < pasted.length; i += 1) {
      next[i] = pasted[i]
    }
    setDigits(next)
    setErrorMessage(null)
    inputRefs.current[Math.min(5, pasted.length)]?.focus()
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (isExpired) {
      setErrorMessage('Ce code a expiré. Demandez un nouveau code.')
      return
    }
    if (otpValue.length !== 6) {
      setErrorMessage('Veuillez saisir les 6 chiffres du code de vérification.')
      return
    }

    setIsVerifying(true)
    setErrorMessage(null)
    setInfoMessage(null)
    try {
      await onVerify(otpValue)
      setIsSuccess(true)
    } catch (err) {
      setErrorMessage(err?.message || 'Code de vérification incorrect ou expiré.')
    } finally {
      setIsVerifying(false)
    }
  }

  const handleResend = async () => {
    if (resendLeft > 0 || isResending) return
    setIsResending(true)
    setErrorMessage(null)
    setInfoMessage(null)
    try {
      const res = await onResend()
      setDigits(['', '', '', '', '', ''])
      setExpiresLeft(res?.expiresInSeconds || 600)
      setResendLeft(res?.resendCooldownSeconds || 60)
      setInfoMessage('Un nouveau code a été envoyé à votre adresse e-mail.')
      inputRefs.current[0]?.focus()
    } catch (err) {
      setErrorMessage(err?.message || 'Impossible de renvoyer le code pour le moment.')
    } finally {
      setIsResending(false)
    }
  }

  if (isSuccess) {
    return (
      <div className="auth-status-card" role="status" aria-live="polite">
        <div className="auth-success-badge">
          <CheckCircle2 aria-hidden="true" />
        </div>
        <h2>Vérification réussie</h2>
        <p>Votre compte étudiant est activé. Redirection vers votre espace PFE…</p>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <div className="auth-envelope" aria-hidden="true">
        <Mail />
      </div>
      <h2>Vérifiez votre adresse e-mail</h2>
      <p>
        Nous avons envoyé un code de vérification à votre adresse e-mail{' '}
        <strong>{maskedEmail || maskEmailDisplay(email)}</strong>.
      </p>

      <div className="otp-grid" role="group" aria-label="Code de vérification à 6 chiffres" onPaste={handlePaste}>
        {digits.map((digit, index) => (
          <input
            key={index}
            ref={(el) => {
              inputRefs.current[index] = el
            }}
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete={index === 0 ? 'one-time-code' : 'off'}
            maxLength={6}
            value={digit}
            disabled={isVerifying || isResending}
            aria-label={`Chiffre ${index + 1} sur 6`}
            className={`otp-box${isExpired ? ' otp-box-expired' : ''}`}
            onChange={(e) => handleDigitChange(index, e.target.value)}
            onKeyDown={(e) => handleKeyDown(index, e)}
          />
        ))}
      </div>

      <div className="auth-meta-row" aria-live="polite">
        <span className={isExpired ? 'auth-expired-text' : ''}>
          <Clock aria-hidden="true" />
          {isExpired ? 'Code expiré' : `Expire dans ${formatTimer(expiresLeft)}`}
        </span>
      </div>

      {errorMessage && (
        <div role="alert">
          <AlertCircle aria-hidden="true" />
          {errorMessage}
        </div>
      )}

      {infoMessage && (
        <div className="auth-info-banner" role="status">
          <CheckCircle2 aria-hidden="true" />
          {infoMessage}
        </div>
      )}

      <button type="submit" className="cta" disabled={isVerifying || isExpired}>
        {isVerifying ? (
          <span className="auth-btn-loading">
            <span className="google-btn-spinner" aria-hidden="true" />
            Vérification…
          </span>
        ) : (
          'Vérifier mon compte'
        )}
      </button>

      <div className="auth-secondary-actions">
        <button
          type="button"
          className="auth-link-btn"
          disabled={resendLeft > 0 || isResending || isVerifying}
          onClick={handleResend}
        >
          <RefreshCw aria-hidden="true" />
          {isResending
            ? 'Envoi en cours…'
            : resendLeft > 0
              ? `Renvoyer le code (${resendLeft}s)`
              : 'Renvoyer le code'}
        </button>

        <button
          type="button"
          className="auth-link-btn muted"
          disabled={isVerifying || isResending}
          onClick={onChangeEmail}
        >
          <ArrowLeft aria-hidden="true" />
          Modifier mon adresse e-mail
        </button>
      </div>
    </form>
  )
}

export default EmailVerificationStep
