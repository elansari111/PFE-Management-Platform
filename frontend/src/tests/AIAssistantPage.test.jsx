import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ToastProvider } from '../components/ui'
import { AuthContext } from '../context/auth-context'
import { AIAssistantPage } from '../pages/ai-assistant'

const mockGetProjects = vi.fn()
const mockGetStatus = vi.fn()
const mockChat = vi.fn()
const mockConfirmAction = vi.fn()

vi.mock('../features/projects', () => ({
  projectService: {
    getProjects: (...args) => mockGetProjects(...args),
  },
}))

vi.mock('../features/ai', () => ({
  aiService: {
    getStatus: (...args) => mockGetStatus(...args),
    chat: (...args) => mockChat(...args),
    confirmAction: (...args) => mockConfirmAction(...args),
  },
}))

function renderAI(role = 'SUPERVISOR') {
  return render(
    <MemoryRouter>
      <ToastProvider>
        <AuthContext.Provider value={{ user: { id: 2, role, email: 'sup@pfe.local' } }}>
          <AIAssistantPage />
        </AuthContext.Provider>
      </ToastProvider>
    </MemoryRouter>
  )
}

describe('AIAssistantPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetProjects.mockResolvedValue({
      content: [{ id: 1, title: 'Plateforme PFE', status: 'IN_PROGRESS' }],
    })
    mockGetStatus.mockResolvedValue({
      configured: false,
      provider: 'groq',
      model: 'llama-3.3-70b-versatile',
    })
    mockChat.mockResolvedValue({
      reply: 'Résumé généré pour Plateforme PFE.',
      source: 'local-fallback',
      suggestedAction: {
        type: 'CREATE_TASK',
        label: 'Créer une tâche de suivi proposée',
        payload: { projectId: 1, title: 'Suivi : Plateforme PFE', priority: 'MEDIUM', status: 'TODO' },
      },
    })
    mockConfirmAction.mockResolvedValue({ executed: true, taskId: 99 })
  })

  it('envoie une question automatiquement sur le projet et permet de confirmer une action', async () => {
    renderAI('SUPERVISOR')

    await waitFor(() => {
      expect(screen.getByText('Mode local (sans clé API)')).toBeInTheDocument()
    })

    const input = screen.getByPlaceholderText(/Écris ton message/i)
    fireEvent.change(input, { target: { value: 'Résume mon projet' } })
    fireEvent.click(screen.getByRole('button', { name: /Envoyer/i }))

    await waitFor(() => {
      expect(screen.getByText('Résumé généré pour Plateforme PFE.')).toBeInTheDocument()
    })

    expect(screen.getByText(/Action proposée :/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Confirmer/i }))

    await waitFor(() => {
      expect(mockConfirmAction).toHaveBeenCalledTimes(1)
    })
  })
})
