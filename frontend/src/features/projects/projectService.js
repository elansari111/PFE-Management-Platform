import { collectPages } from '../../services/collectPages'
import apiClient from '../../services/apiClient'
import { isMockEnabled, projectMockService } from '../../mocks'

export const projectService = {
  /**
   * Lister les projets avec pagination et filtres
   */
  async getProjects({
    status = null,
    page = 0,
    size = 10,
    sortBy = 'createdAt',
    direction = 'DESC',
    search = '',
    category = '',
    technology = '',
  } = {}) {
    if (isMockEnabled()) {
      return projectMockService.getAllProjects({
        status,
        page,
        size,
        sortBy,
        direction,
        search,
      })
    }

    const params = {
      page,
      size,
      sortBy,
      direction,
    }

    if (category) params.category = category
    if (technology) params.technologies = technology
    if (status && status !== 'ALL') {
      params.status = status
    }

    if (search.trim()) {
      const list = await collectPages((index) =>
        this.getProjects({ ...params, page: index, size: 100 }),
      )
      const term = search.trim().toLowerCase()
      const results = list.filter((p) =>
        [p.title, p.description].join(' ').toLowerCase().includes(term),
      )
      return {
        content: results.slice(page * size, (page + 1) * size),
        totalElements: results.length,
        totalPages: Math.ceil(results.length / size),
        pageNumber: page,
        pageSize: size,
      }
    }
    const response = await apiClient.get('/projects', { params })
    return response.data
  },

  /**
   * Consulter un projet par son identifiant
   */
  async getProjectById(id) {
    if (isMockEnabled()) {
      return projectMockService.getProjectById(id)
    }

    const response = await apiClient.get(`/projects/${id}`)
    return response.data
  },

  /**
   * Créer un nouveau projet (requiert JWT côté Spring Boot)
   */
  async createProject(projectData) {
    if (isMockEnabled()) {
      return projectMockService.createProject(projectData)
    }

    const payload = {
      title: projectData.title?.trim(),
      description: projectData.description?.trim() || null,
      status: projectData.status || 'PROPOSED',
      startDate: projectData.startDate || null,
      endDate: projectData.endDate || null,
      githubUrl: projectData.githubUrl?.trim() || null,
      category: projectData.category?.trim() || null,
      technologies: projectData.technologies?.trim() || null,
    }

    const response = await apiClient.post('/projects', payload)
    return response.data
  },

  /**
   * Modifier un projet existant
   */
  async updateProject(id, projectData) {
    if (isMockEnabled()) {
      return projectMockService.updateProject(id, projectData)
    }

    const payload = {
      title: projectData.title?.trim(),
      description: projectData.description?.trim() || null,
      status: projectData.status,
      startDate: projectData.startDate || null,
      endDate: projectData.endDate || null,
      githubUrl: projectData.githubUrl?.trim() || null,
      category: projectData.category?.trim() || null,
      technologies: projectData.technologies?.trim() || null,
    }

    const response = await apiClient.put(`/projects/${id}`, payload)
    return response.data
  },

  /**
   * Supprimer un projet
   */
  async deleteProject(id) {
    if (isMockEnabled()) {
      return projectMockService.deleteProject(id)
    }

    await apiClient.delete(`/projects/${id}`)
    return true
  },

  /**
   * Calcule les métriques globales pour le tableau de bord
   */
  async getDashboardStats() {
    try {
      const list = await collectPages((page) =>
        this.getProjects({ page, size: 50, sortBy: 'createdAt', direction: 'DESC' }),
      )
      const total = list.length

      const inProgress = list.filter((p) => p.status === 'IN_PROGRESS').length
      const approved = list.filter((p) => p.status === 'APPROVED').length
      const pending = list.filter((p) => p.status === 'PENDING').length
      const proposed = list.filter((p) => p.status === 'PROPOSED').length
      const completed = list.filter((p) => p.status === 'COMPLETED').length
      const archived = list.filter((p) => p.status === 'ARCHIVED').length

      const distribution = [
        { name: 'En cours', status: 'IN_PROGRESS', count: inProgress, color: '#1E3A8A' },
        { name: 'Validés', status: 'APPROVED', count: approved, color: '#0DAD98' },
        { name: 'En attente', status: 'PENDING', count: pending, color: '#F59E0B' },
        { name: 'Proposés', status: 'PROPOSED', count: proposed, color: '#64748B' },
        { name: 'Terminés', status: 'COMPLETED', count: completed, color: '#10B981' },
        { name: 'Archivés', status: 'ARCHIVED', count: archived, color: '#94A3B8' },
      ]

      return {
        total,
        inProgress,
        approved,
        pending,
        proposed,
        completed,
        archived,
        distribution,
        recentProjects: list.slice(0, 5),
        isMock: isMockEnabled(),
      }
    } catch {
      // En cas de backend éteint en mode API, retour de structure vide sans bloquer
      return {
        total: 0,
        inProgress: 0,
        approved: 0,
        pending: 0,
        proposed: 0,
        completed: 0,
        archived: 0,
        distribution: [],
        recentProjects: [],
        isMock: false,
        error: true,
      }
    }
  },

  async getProjectMembers(projectId) {
    if (isMockEnabled()) return []
    const response = await apiClient.get(`/projects/${projectId}/members`)
    return response.data
  },

  async addProjectMember(projectId, userId) {
    if (isMockEnabled()) return null
    const response = await apiClient.post(`/projects/${projectId}/members`, { userId })
    return response.data
  },

  async removeProjectMember(projectId, userId) {
    if (isMockEnabled()) return true
    await apiClient.delete(`/projects/${projectId}/members/${userId}`)
    return true
  },

  async proposeProject(projectData, rejectedId = null) {
    const fields = ['title', 'description', 'startDate', 'endDate', 'githubUrl', 'category', 'technologies']
    const payload = Object.fromEntries(fields.map((f) => [f, projectData[f]?.trim() || null]))
    const response = rejectedId
      ? await apiClient.put(`/projects/${rejectedId}/repropose`, payload)
      : await apiClient.post('/projects/propose', payload)
    return response.data
  },

  async getRequests() {
    if (isMockEnabled()) return []
    const response = await apiClient.get('/requests')
    return response.data
  },

  async decideRequest(id, decision) {
    await apiClient.patch(`/requests/${id}`, { decision })
  },

  async joinProject(projectId) {
    if (isMockEnabled()) return null
    const response = await apiClient.post(`/projects/${projectId}/join`)
    return response.data
  },
}

export default projectService
