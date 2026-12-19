import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { NotificationsPage } from '../pages/notifications'
import { ToastProvider } from '../components/ui'
import { notificationService } from '../features/notifications'

vi.mock('../features/notifications', () => ({
  notificationService: {
    list: vi.fn(),
    markAsRead: vi.fn(),
    markAllAsRead: vi.fn(),
    remove: vi.fn(),
  },
  notifyNotificationsChanged: vi.fn(),
}))

const sampleNotifications = [
  {
    id: 1,
    type: 'TASK_ASSIGNED',
    title: 'Nouvelle tâche assignée',
    message: "La tâche 'Rédiger le rapport' vous a été assignée.",
    read: false,
    createdAt: '2026-11-27T10:30:00',
  },
  {
    id: 2,
    type: 'DELIVERABLE_REVIEWED',
    title: 'Livrable validé',
    message: "Votre livrable 'Rapport final' a été validé.",
    read: true,
    createdAt: '2026-11-26T09:00:00',
  },
]

function renderPage() {
  return render(
    <ToastProvider>
      <NotificationsPage />
    </ToastProvider>
  )
}

describe('Page Notifications', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    notificationService.list.mockResolvedValue(sampleNotifications)
    notificationService.markAsRead.mockResolvedValue()
    notificationService.markAllAsRead.mockResolvedValue()
    notificationService.remove.mockResolvedValue()
  })

  it('affiche les notifications reçues', async () => {
    renderPage()

    expect(await screen.findByText('Nouvelle tâche assignée')).toBeInTheDocument()
    expect(screen.getByText('Livrable validé')).toBeInTheDocument()
    expect(screen.getByText('Nouveau')).toBeInTheDocument()
  })

  it('affiche un message quand il n’y a aucune notification', async () => {
    notificationService.list.mockResolvedValue([])
    renderPage()

    expect(await screen.findByText('Aucune notification')).toBeInTheDocument()
  })

  it('marque une notification comme lue', async () => {
    renderPage()
    await screen.findByText('Nouvelle tâche assignée')

    fireEvent.click(screen.getByRole('button', { name: /Marquer .* comme lue/ }))

    await waitFor(() => {
      expect(notificationService.markAsRead).toHaveBeenCalledWith(1)
    })
    await waitFor(() => {
      expect(screen.queryByText('Nouveau')).not.toBeInTheDocument()
    })
  })

  it('marque toutes les notifications comme lues', async () => {
    renderPage()
    await screen.findByText('Nouvelle tâche assignée')

    fireEvent.click(screen.getByRole('button', { name: /Tout marquer comme lu/ }))

    await waitFor(() => {
      expect(notificationService.markAllAsRead).toHaveBeenCalled()
    })
  })

  it('supprime une notification', async () => {
    renderPage()
    await screen.findByText('Livrable validé')

    fireEvent.click(screen.getByRole('button', { name: /Supprimer .*Livrable validé/ }))

    await waitFor(() => {
      expect(notificationService.remove).toHaveBeenCalledWith(2)
    })
    await waitFor(() => {
      expect(screen.queryByText('Livrable validé')).not.toBeInTheDocument()
    })
  })

  it('recharge la liste avec le filtre « Non lues »', async () => {
    renderPage()
    await screen.findByText('Nouvelle tâche assignée')

    fireEvent.click(screen.getByRole('tab', { name: 'Non lues' }))

    await waitFor(() => {
      expect(notificationService.list).toHaveBeenCalledWith({ unreadOnly: true })
    })
  })
})