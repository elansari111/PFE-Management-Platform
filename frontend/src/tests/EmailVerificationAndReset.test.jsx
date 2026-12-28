import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { EmailVerificationStep } from '../components/auth'
import { PasswordPage } from '../pages/auth/PasswordPage'
import apiClient from '../services/apiClient'

describe('Vérification Email OTP & Mot de passe oublié (Frontend)', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('affiche les 6 cases OTP, supporte le collage et soumet le code complet', async () => {
    const onVerify = vi.fn().mockResolvedValue(undefined)
    render(
      <EmailVerificationStep
        email="yassine@etu.local"
        maskedEmail="ya***@etu.local"
        expiresInSeconds={600}
        resendCooldownSeconds={60}
        onVerify={onVerify}
        onResend={vi.fn()}
        onChangeEmail={vi.fn()}
      />,
    )

    expect(screen.getByText('Vérifiez votre adresse e-mail')).toBeInTheDocument()
    expect(screen.getByText('ya***@etu.local')).toBeInTheDocument()
    expect(screen.getByText('Expire dans 10:00')).toBeInTheDocument()

    const firstBox = screen.getByLabelText('Chiffre 1 sur 6')
    fireEvent.paste(firstBox, {
      clipboardData: { getData: () => '482910' },
    })

    expect(screen.getByLabelText('Chiffre 6 sur 6')).toHaveValue('0')

    fireEvent.click(screen.getByRole('button', { name: 'Vérifier mon compte' }))

    await waitFor(() => {
      expect(onVerify).toHaveBeenCalledWith('482910')
      expect(screen.getByText('Vérification réussie')).toBeInTheDocument()
    })
  })

  it('affiche l’état expiré et permet le renvoi lorsque le délai est écoulé', async () => {
    const onResend = vi.fn().mockResolvedValue({
      expiresInSeconds: 600,
      resendCooldownSeconds: 60,
    })

    render(
      <EmailVerificationStep
        email="yassine@etu.local"
        expiresInSeconds={0}
        resendCooldownSeconds={0}
        onVerify={vi.fn()}
        onResend={onResend}
        onChangeEmail={vi.fn()}
      />,
    )

    expect(screen.getByText('Code expiré')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Vérifier mon compte' })).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: /Renvoyer le code/i }))
    await waitFor(() => {
      expect(onResend).toHaveBeenCalledTimes(1)
      expect(screen.getByText('Expire dans 10:00')).toBeInTheDocument()
    })
  })

  it('gère le parcours mot de passe oublié et affiche la confirmation d’envoi', async () => {
    vi.spyOn(apiClient, 'post').mockResolvedValueOnce({
      data: {
        message:
          'Si un compte correspond à cette adresse email, vous recevrez un lien de réinitialisation.',
      },
    })

    render(
      <MemoryRouter initialEntries={['/forgot-password']}>
        <Routes>
          <Route path="/forgot-password" element={<PasswordPage />} />
        </Routes>
      </MemoryRouter>,
    )

    fireEvent.change(screen.getByLabelText('Adresse e-mail'), {
      target: { value: 'student@pfe.local' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer le lien' }))

    await waitFor(() => {
      expect(screen.getByText('E-mail de réinitialisation envoyé')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Retour à la connexion' })).toBeInTheDocument()
    })
  })

  it('affiche lien invalide si aucun token et gère le succès de réinitialisation', async () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={['/reset-password']}>
        <Routes>
          <Route path="/reset-password" element={<PasswordPage reset />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(screen.getByText('Lien invalide ou expiré')).toBeInTheDocument()
    unmount()

    vi.spyOn(apiClient, 'post').mockResolvedValueOnce({ status: 204 })

    render(
      <MemoryRouter initialEntries={['/reset-password#validtoken123']}>
        <Routes>
          <Route path="/reset-password" element={<PasswordPage reset />} />
        </Routes>
      </MemoryRouter>,
    )

    fireEvent.change(screen.getByLabelText('Nouveau mot de passe'), {
      target: { value: 'NewPassword123!' },
    })
    fireEvent.change(screen.getByLabelText('Confirmer le mot de passe'), {
      target: { value: 'NewPassword123!' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer le mot de passe' }))

    await waitFor(() => {
      expect(screen.getByText('Mot de passe modifié')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Retour à la connexion' })).toBeInTheDocument()
    })
  })
})
