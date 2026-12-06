import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { TasksPage } from '../pages/tasks'
import { ToastProvider } from '../components/ui/Toast'
import { taskService } from '../features/tasks'
import { projectService } from '../features/projects'
import { useAuth } from '../context/useAuth'

vi.mock('../features/tasks', () => ({
  taskService: {
    getTasks: vi.fn(),
    updateTaskStatus: vi.fn(),
    createTask: vi.fn(),
    getProjectMembers: vi.fn(),
  },
}))

vi.mock('../features/projects', () => ({
  projectService: {
    getProjects: vi.fn(),
  },
}))

vi.mock('../context/useAuth', () => ({
  useAuth: vi.fn(),
}))

const sampleTasks = {
  content: [
    {
      id: 1,
      title: 'Concevoir le schema de la base',
      description: 'Diagramme UML',
      status: 'IN_PROGRESS',
      priority: 'HIGH',
      dueDate: '2099-12-15',
      projectId: 1,
      projectTitle: 'Plateforme PFE',
      assignedTo: { id: 3, firstName: 'Salma', lastName: 'Test' },
    },
    {
      id: 2,
      title: 'Preparer la soutenance',
      status: 'TODO',
      priority: 'LOW',
      projectId: 1,
    },
  ],
  totalElements: 2,
}

const renderPage = () =>
  render(
    <ToastProvider>
      <TasksPage />
    </ToastProvider>
  )

describe('Page Tâches (Kanban)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useAuth.mockReturnValue({ user: { role: 'STUDENT' } })
  })

  it('affiche les tâches dans les bonnes colonnes', async () => {
    taskService.getTasks.mockResolvedValue(sampleTasks)
    renderPage()

    expect(await screen.findByText('Concevoir le schema de la base')).toBeInTheDocument()
    expect(screen.getByText('Preparer la soutenance')).toBeInTheDocument()
    expect(screen.getByText('Salma Test')).toBeInTheDocument()

    const enCours = screen.getByRole('region', { name: 'Colonne En cours' })
    expect(enCours).toHaveTextContent('Concevoir le schema de la base')
    const aFaire = screen.getByRole('region', { name: 'Colonne À faire' })
    expect(aFaire).toHaveTextContent('Preparer la soutenance')
  })

  it("affiche un état vide quand aucune tâche n'existe", async () => {
    taskService.getTasks.mockResolvedValue({ content: [], totalElements: 0 })
    renderPage()

    expect(await screen.findByText('Aucune tâche à afficher')).toBeInTheDocument()
  })

  it('affiche une erreur si le backend est inaccessible', async () => {
    taskService.getTasks.mockRejectedValue({ message: 'Impossible de contacter le serveur backend.' })
    renderPage()

    expect(await screen.findByText('Impossible de contacter le serveur backend.')).toBeInTheDocument()
  })

  it('change le statut via le sélecteur et appelle le backend', async () => {
    taskService.getTasks.mockResolvedValue(sampleTasks)
    taskService.updateTaskStatus.mockResolvedValue({ ...sampleTasks.content[1], status: 'DONE' })
    renderPage()

    const select = await screen.findByLabelText('Changer le statut de la tâche Preparer la soutenance')
    fireEvent.change(select, { target: { value: 'DONE' } })

    await waitFor(() => {
      expect(taskService.updateTaskStatus).toHaveBeenCalledWith(2, 'DONE')
    })
    const termine = screen.getByRole('region', { name: 'Colonne Terminé' })
    await waitFor(() => expect(termine).toHaveTextContent('Preparer la soutenance'))
  })

  it('masque le bouton « Nouvelle tâche » pour un étudiant', async () => {
    taskService.getTasks.mockResolvedValue(sampleTasks)
    renderPage()

    await screen.findByText('Concevoir le schema de la base')
    expect(screen.queryByRole('button', { name: 'Nouvelle tâche' })).not.toBeInTheDocument()
  })

  it('crée une tâche depuis la fenêtre « Nouvelle tâche » (encadrant)', async () => {
    useAuth.mockReturnValue({ user: { role: 'SUPERVISOR' } })
    taskService.getTasks.mockResolvedValue(sampleTasks)
    projectService.getProjects.mockResolvedValue({ content: [{ id: 1, title: 'Projet DevOps' }] })
    taskService.getProjectMembers.mockResolvedValue([{ userId: 3, firstName: 'Salma', lastName: 'Test' }])
    taskService.createTask.mockResolvedValue({ id: 9 })
    renderPage()

    await screen.findByText('Concevoir le schema de la base')
    fireEvent.click(screen.getByRole('button', { name: 'Nouvelle tâche' }))

    fireEvent.change(await screen.findByLabelText(/Titre/), { target: { value: 'Écrire la documentation' } })
    await screen.findByRole('option', { name: 'Projet DevOps' })
    fireEvent.change(screen.getByLabelText(/Projet/), { target: { value: '1' } })
    await screen.findByRole('option', { name: 'Salma Test' })
    fireEvent.change(screen.getByLabelText(/Assignée à/), { target: { value: '3' } })
    fireEvent.click(screen.getByRole('button', { name: 'Créer la tâche' }))

    await waitFor(() => {
      expect(taskService.createTask).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Écrire la documentation',
          projectId: 1,
          assignedToId: 3,
          status: 'TODO',
          priority: 'MEDIUM',
        })
      )
    })
    await waitFor(() => expect(taskService.getTasks).toHaveBeenCalledTimes(2))
  })

  it('refuse un formulaire vide sans appeler le backend', async () => {
    useAuth.mockReturnValue({ user: { role: 'ADMIN' } })
    taskService.getTasks.mockResolvedValue(sampleTasks)
    projectService.getProjects.mockResolvedValue({ content: [] })
    renderPage()

    await screen.findByText('Concevoir le schema de la base')
    fireEvent.click(screen.getByRole('button', { name: 'Nouvelle tâche' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Créer la tâche' }))

    expect(await screen.findByText('Le titre est obligatoire.')).toBeInTheDocument()
    expect(screen.getByText('Choisissez un projet.')).toBeInTheDocument()
    expect(taskService.createTask).not.toHaveBeenCalled()
  })
})