import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { ProfilePage } from '../pages/profile'
import { SettingsPage } from '../pages/settings'
import { ToastProvider } from '../components/ui'
import { profileService } from '../features/profile'
import { useAuth } from '../context/useAuth'

vi.mock('../features/profile', () => ({
  profileService: {
    updateProfile: vi.fn(),
    changePassword: vi.fn(),
  },
}))

vi.mock('../context/useAuth', () => ({
  useAuth: vi.fn(),
  default: vi.fn(),
}))

const currentUser = {
  id: 7,
  firstName: 'Salma',
  lastName: 'Benali',
  email: 'salma@univ.ma',
  role: 'STUDENT',
  createdAt: '2026-02-11T10:30:00',
}

function renderWithToast(ui) {
  return render(<ToastProvider>{ui}</ToastProvider>)
}

describe('Page Profil', () => {
  let updateUser

  beforeEach(() => {
    vi.clearAllMocks()
    updateUser = vi.fn()
    useAuth.mockReturnValue({ user: currentUser, updateUser, logout: vi.fn() })
  })

  it('affiche les informations du compte connecté', () => {
    renderWithToast(<ProfilePage />)

    expect(screen.getByDisplayValue('Salma')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Benali')).toBeInTheDocument()
    expect(screen.getByDisplayValue('salma@univ.ma')).toBeDisabled()
    expect(screen.getByText('Étudiant')).toBeInTheDocument()
  })

  it('enregistre le nouveau nom et met à jour la session', async () => {
    profileService.updateProfile.mockResolvedValue({ ...currentUser, firstName: 'Sara' })
    renderWithToast(<ProfilePage />)

    fireEvent.change(screen.getByLabelText(/Prénom/), { target: { value: 'Sara' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))

    await waitFor(() => {
      expect(profileService.updateProfile).toHaveBeenCalled()
      expect(updateUser).toHaveBeenCalledWith({ ...currentUser, firstName: 'Sara' })
    })
  })

  it('refuse un prénom trop court sans appeler l’API', async () => {
    renderWithToast(<ProfilePage />)

    fireEvent.change(screen.getByLabelText(/Prénom/), { target: { value: 'S' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))

    expect(await screen.findByText(/Le prénom doit comporter/)).toBeInTheDocument()
    expect(profileService.updateProfile).not.toHaveBeenCalled()
  })

  it('refuse un mot de passe dont la confirmation est différente', async () => {
    renderWithToast(<ProfilePage />)

    fireEvent.change(screen.getByLabelText(/Mot de passe actuel/), { target: { value: 'ancien-mdp' } })
    fireEvent.change(screen.getByLabelText(/Nouveau mot de passe/), { target: { value: 'nouveau-mdp-123' } })
    fireEvent.change(screen.getByLabelText(/Confirmer le mot de passe/), { target: { value: 'autre-chose' } })
    fireEvent.click(screen.getByRole('button', { name: 'Changer le mot de passe' }))

    expect(await screen.findByText(/La confirmation ne correspond pas/)).toBeInTheDocument()
    expect(profileService.changePassword).not.toHaveBeenCalled()
  })

  it('change le mot de passe quand le formulaire est valide', async () => {
    profileService.changePassword.mockResolvedValue()
    renderWithToast(<ProfilePage />)

    fireEvent.change(screen.getByLabelText(/Mot de passe actuel/), { target: { value: 'ancien-mdp' } })
    fireEvent.change(screen.getByLabelText(/Nouveau mot de passe/), { target: { value: 'nouveau-mdp-123' } })
    fireEvent.change(screen.getByLabelText(/Confirmer le mot de passe/), { target: { value: 'nouveau-mdp-123' } })
    fireEvent.click(screen.getByRole('button', { name: 'Changer le mot de passe' }))

    await waitFor(() => {
      expect(profileService.changePassword).toHaveBeenCalledWith({
        currentPassword: 'ancien-mdp',
        newPassword: 'nouveau-mdp-123',
      })
    })
  })
})

describe('Page Paramètres', () => {
  it('affiche la configuration et le bouton de déconnexion', () => {
    const logout = vi.fn()
    useAuth.mockReturnValue({ user: currentUser, logout })
    renderWithToast(<SettingsPage />)

    expect(screen.getByText('URL de l’API backend')).toBeInTheDocument()
    expect(screen.queryByText('Outils d’administration')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Se déconnecter' }))
    expect(logout).toHaveBeenCalled()
  })

  it('affiche les outils d’administration pour un ADMIN', () => {
    useAuth.mockReturnValue({ user: { ...currentUser, role: 'ADMIN' }, logout: vi.fn() })
    renderWithToast(<SettingsPage />)

    expect(screen.getByText('Outils d’administration')).toBeInTheDocument()
  })
})