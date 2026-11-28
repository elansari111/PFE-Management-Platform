import apiClient from '../../services/apiClient'
import { isMockEnabled } from '../../mocks'

export const profileService = {
  /**
   * Modifier le prénom et le nom de l'utilisateur connecté (PUT /auth/me).
   * En mode démo, la modification est simulée localement.
   */
  async updateProfile({ firstName, lastName }, currentUser = {}) {
    const payload = {
      firstName: firstName?.trim(),
      lastName: lastName?.trim(),
    }

    if (isMockEnabled()) {
      return { ...currentUser, ...payload }
    }

    const response = await apiClient.put('/auth/me', payload)
    return response.data
  },

  /**
   * Changer le mot de passe de l'utilisateur connecté (PUT /auth/me/password).
   */
  async changePassword({ currentPassword, newPassword }) {
    if (isMockEnabled()) {
      return
    }

    await apiClient.put('/auth/me/password', { currentPassword, newPassword })
  },
}

export default profileService