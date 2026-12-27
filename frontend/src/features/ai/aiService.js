import apiClient from '../../services/apiClient'
import { isMockEnabled } from '../../mocks'

export const aiService = {
  async getStatus() {
    if (isMockEnabled()) {
      return { configured: false, provider: 'local', model: 'mock' }
    }
    const response = await apiClient.get('/ai/status')
    return response.data
  },

  async getHistory(projectId) {
    const res = await apiClient.get('/ai/history', { params: { projectId: projectId || undefined } })
    return res.data
  },

  async clearHistory(projectId) {
    await apiClient.delete('/ai/history', { params: { projectId: projectId || undefined } })
  },

  async uploadFile(path, file, name) {
    const form = new FormData()
    form.append('file', file, name || file.name)
    const res = await apiClient.post(path, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 60000,
    })
    return res.data
  },

  async chat({ projectId, githubUrl, mode = 'chat', message, history = [], attachment = null }) {
    if (isMockEnabled()) {
      return {
        reply: `Mode démo actif. Votre question « ${message} » a bien été reçue.`,
        source: 'mock',
        suggestedAction: null,
        disclaimer:
          'L’assistant fournit des suggestions ; les validations, évaluations et décisions restent humaines.',
      }
    }
    const response = await apiClient.post('/ai/chat', {
      projectId: projectId ? Number(projectId) : null,
      githubUrl: githubUrl ? githubUrl.trim() : null,
      mode,
      message,
      history,
      attachment,
    })
    return response.data
  },

  async confirmAction(action) {
    const response = await apiClient.post('/ai/confirm-action', {
      type: action.type,
      payload: action.payload,
    })
    return response.data
  },
}

export default aiService
