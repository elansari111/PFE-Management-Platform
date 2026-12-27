import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { GoogleAuthButton } from '../components/auth'
import { AuthPage } from '../pages/auth'
import { AuthContext } from '../context/auth-context'
import { ToastProvider } from '../components/ui'

const mockNavigate = vi.fn()

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom')
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  }
})

describe('Authentification Google (Frontend)', () => {
  beforeEach(() => {
    mockNavigate.mockReset()
  })

  it('affiche le bouton GoogleAuthButton avec état de chargement et désactivation', () => {
    const onClick = vi.fn()
    const { rerender } = render(<GoogleAuthButton onClick={onClick} />)

    const button = screen.getByRole('button', { name: /Continuer avec Google/i })
    expect(button).toBeEnabled()
    fireEvent.click(button)
    expect(onClick).toHaveBeenCalledTimes(1)

    rerender(<GoogleAuthButton onClick={onClick} isLoading />)
    const loadingBtn = screen.getByRole('button', { name: /Connexion avec Google/i })
    expect(loadingBtn).toBeDisabled()
    expect(loadingBtn).toHaveAttribute('aria-busy', 'true')
  })

  it('affiche le séparateur OU et le bouton Google sur Connexion et Inscription', () => {
    const authValue = {
      user: null,
      token: null,
      isAuthenticated: false,
      isLoading: false,
      login: vi.fn(),
      register: vi.fn(),
      loginWithGoogle: vi.fn(),
      linkGoogleAccount: vi.fn(),
      logout: vi.fn(),
      updateUser: vi.fn(),
    }

    render(
      <ToastProvider>
        <AuthContext.Provider value={authValue}>
          <MemoryRouter>
            <AuthPage />
          </MemoryRouter>
        </AuthContext.Provider>
      </ToastProvider>,
    )

    expect(screen.getByText('OU')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Continuer avec Google/i })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Inscription' }))
    expect(screen.getByText('OU')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Continuer avec Google/i })).toBeInTheDocument()
  })

  it('déclenche loginWithGoogle et redirige vers /dashboard en cas de succès', async () => {
    const loginWithGoogle = vi.fn().mockResolvedValue({
      id: 10,
      firstName: 'Yassine',
      lastName: 'Ansari',
      email: 'yassine@gmail.com',
      role: 'STUDENT',
    })

    render(
      <ToastProvider>
        <AuthContext.Provider
          value={{
            user: null,
            token: null,
            isAuthenticated: false,
            isLoading: false,
            login: vi.fn(),
            register: vi.fn(),
            loginWithGoogle,
            linkGoogleAccount: vi.fn(),
            logout: vi.fn(),
            updateUser: vi.fn(),
          }}
        >
          <MemoryRouter>
            <AuthPage />
          </MemoryRouter>
        </AuthContext.Provider>
      </ToastProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: /Continuer avec Google/i }))

    await waitFor(() => {
      expect(loginWithGoogle).toHaveBeenCalledTimes(1)
      expect(mockNavigate).toHaveBeenCalledWith('/dashboard', { replace: true })
    })
  })

  it('affiche un message d’erreur en français si la connexion Google échoue', async () => {
    const loginWithGoogle = vi
      .fn()
      .mockRejectedValue(new Error('La fenêtre de connexion Google a été fermée avant la fin.'))

    render(
      <ToastProvider>
        <AuthContext.Provider
          value={{
            user: null,
            token: null,
            isAuthenticated: false,
            isLoading: false,
            login: vi.fn(),
            register: vi.fn(),
            loginWithGoogle,
            linkGoogleAccount: vi.fn(),
            logout: vi.fn(),
            updateUser: vi.fn(),
          }}
        >
          <MemoryRouter>
            <AuthPage />
          </MemoryRouter>
        </AuthContext.Provider>
      </ToastProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: /Continuer avec Google/i }))

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'La fenêtre de connexion Google a été fermée avant la fin.',
      )
    })
  })
})
