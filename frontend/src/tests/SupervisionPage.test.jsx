import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ToastProvider } from '../components/ui'
import { AuthContext } from '../context/auth-context'
import { SupervisionPage } from '../pages/supervision'

const mockGetSupervisors = vi.fn()
const mockGetMeetings = vi.fn()
const mockGetEvaluations = vi.fn()
const mockCreateMeeting = vi.fn()
const mockGetAllProjects = vi.fn()

vi.mock('../features/supervision', () => ({
  supervisionService: {
    getSupervisors: (...args) => mockGetSupervisors(...args),
    getMeetings: (...args) => mockGetMeetings(...args),
    getEvaluations: (...args) => mockGetEvaluations(...args),
    createMeeting: (...args) => mockCreateMeeting(...args),
    updateMeetingStatus: vi.fn(),
    deleteMeeting: vi.fn(),
    createEvaluation: vi.fn(),
  },
}))

vi.mock('../features/projects', () => ({
  projectService: {
    getAllProjects: (...args) => mockGetAllProjects(...args),
  },
}))

function renderSupervision(role = 'SUPERVISOR') {
  return render(
    <MemoryRouter>
      <ToastProvider>
        <AuthContext.Provider value={{ user: { id: 2, role, email: 'sup@pfe.local' } }}>
          <SupervisionPage />
        </AuthContext.Provider>
      </ToastProvider>
    </MemoryRouter>
  )
}

describe('SupervisionPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetSupervisors.mockResolvedValue([
      {
        id: 2,
        firstName: 'Encadrant',
        lastName: 'Demo',
        email: 'sup@pfe.local',
        role: 'SUPERVISOR',
        projectsCount: 2,
        meetingsCount: 1,
      },
    ])
    mockGetMeetings.mockResolvedValue([
      {
        id: 1,
        projectId: 1,
        projectTitle: 'Plateforme PFE',
        supervisorName: 'Encadrant Demo',
        title: 'Revue Sprint 1',
        meetingType: 'FOLLOW_UP',
        scheduledAt: '2026-12-20T10:00:00Z',
        location: 'Salle B2',
        status: 'SCHEDULED',
      },
    ])
    mockGetEvaluations.mockResolvedValue([
      {
        id: 1,
        projectId: 1,
        projectTitle: 'Plateforme PFE',
        evaluatorName: 'Encadrant Demo',
        score: 18,
        comments: 'Très bon avancement',
        evaluatedAt: '2026-12-18T15:00:00Z',
      },
    ])
    mockGetAllProjects.mockResolvedValue({
      content: [{ id: 1, title: 'Plateforme PFE' }],
    })
  })

  it('affiche les réunions, évaluations et annuaire encadrants', async () => {
    renderSupervision('SUPERVISOR')

    await waitFor(() => {
      expect(screen.getByText('Revue Sprint 1')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('button', { name: /Évaluations/i }))
    expect(screen.getByText('18 / 20')).toBeInTheDocument()
    expect(screen.getByText('Très bon avancement')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Annuaire Encadrants/i }))
    expect(screen.getByText('Encadrant Demo')).toBeInTheDocument()
  })

  it('masque les boutons de création pour un étudiant', async () => {
    renderSupervision('STUDENT')

    await waitFor(() => {
      expect(screen.getByText('Revue Sprint 1')).toBeInTheDocument()
    })

    expect(screen.queryByRole('button', { name: /Planifier une réunion/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Noter un projet/i })).not.toBeInTheDocument()
  })
})
