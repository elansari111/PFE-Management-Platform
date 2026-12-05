import apiClient from '../../services/apiClient'
import { isMockEnabled } from '../../mocks'

/** Événement émis après chaque modification, pour rafraîchir les compteurs (barre du haut, menu latéral). */
export const NOTIFICATIONS_CHANGED_EVENT = 'pfe:notifications-changed'

export function notifyNotificationsChanged() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED_EVENT))
  }
}

export const notificationService = {
  /** Liste des notifications de l'utilisateur connecté (GET /notifications). */
  async list({ unreadOnly = false } = {}) {
    if (isMockEnabled()) return []
    const response = await apiClient.get('/notifications', { params: { unreadOnly } })
    return response.data
  },

  /** Nombre de notifications non lues (GET /notifications/unread-count). */
  async getUnreadCount() {
    if (isMockEnabled()) return 0
    const response = await apiClient.get('/notifications/unread-count')
    return response.data.count
  },

  async markAsRead(id) {
    if (isMockEnabled()) return
    await apiClient.patch(`/notifications/${id}/read`)
  },

  async markAllAsRead() {
    if (isMockEnabled()) return
    await apiClient.patch('/notifications/read-all')
  },

  async remove(id) {
    if (isMockEnabled()) return
    await apiClient.delete(`/notifications/${id}`)
  },
}

export default notificationService