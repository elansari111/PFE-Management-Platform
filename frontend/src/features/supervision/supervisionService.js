import apiClient from '../../services/apiClient'
import { isMockEnabled } from '../../mocks'

export const supervisionService = {
  async getSupervisors() {
    if (isMockEnabled()) return []
    const response = await apiClient.get('/supervision/supervisors')
    return response.data
  },

  async getMeetings(projectId) {
    if (isMockEnabled()) return []
    const params = projectId ? { projectId } : {}
    const response = await apiClient.get('/supervision/meetings', { params })
    return response.data
  },

  async createMeeting(payload) {
    const response = await apiClient.post('/supervision/meetings', payload)
    return response.data
  },

  async updateMeetingStatus(id, status, notes) {
    const response = await apiClient.patch(`/supervision/meetings/${id}`, { status, notes })
    return response.data
  },

  async deleteMeeting(id) {
    await apiClient.delete(`/supervision/meetings/${id}`)
  },

  async getEvaluations(projectId) {
    if (isMockEnabled()) return []
    const params = projectId ? { projectId } : {}
    const response = await apiClient.get('/supervision/evaluations', { params })
    return response.data
  },

  async createEvaluation(payload) {
    const response = await apiClient.post('/supervision/evaluations', payload)
    return response.data
  },
}

export default supervisionService
