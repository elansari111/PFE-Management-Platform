import { describe, it, expect, vi, beforeEach } from 'vitest'
import request from 'supertest'

const mockQuery = vi.fn()

vi.mock('../src/config/db.js', () => ({
  query: (...args) => mockQuery(...args),
  getPool: vi.fn(),
  runMigrations: vi.fn(),
  closePool: vi.fn(),
}))

const { createApp } = await import('../src/app.js')
const { signToken } = await import('../src/middleware/auth.js')

describe('AI Assistant API (/api/v1/ai)', () => {
  const app = createApp()

  beforeEach(() => {
    mockQuery.mockReset()
  })

  it('GET /api/v1/ai/status returns configuration state', async () => {
    const token = signToken({ id: 5, email: 'student@pfe.local', role: 'STUDENT' })
    const res = await request(app)
      .get('/api/v1/ai/status')
      .set('Authorization', `Bearer ${token}`)

    expect(res.status).toBe(200)
    expect(res.body).toHaveProperty('configured')
    expect(res.body).toHaveProperty('provider')
    expect(res.body).toHaveProperty('model')
  })

  it('POST /api/v1/ai/chat forbids STUDENT on a project they are not member of', async () => {
    const token = signToken({ id: 5, email: 'student@pfe.local', role: 'STUDENT' })
    mockQuery
      .mockResolvedValueOnce([{ id: 1, title: 'Projet Secret', status: 'IN_PROGRESS' }])
      .mockResolvedValueOnce([]) // not a member

    const res = await request(app)
      .post('/api/v1/ai/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({ projectId: 1, mode: 'summary', message: 'Résume le projet' })

    expect(res.status).toBe(403)
  })

  it('POST /api/v1/ai/chat returns contextual summary and suggestedAction for SUPERVISOR', async () => {
    const token = signToken({ id: 2, email: 'sup@pfe.local', role: 'SUPERVISOR' })
    mockQuery
      .mockResolvedValueOnce([{ id: 1, title: 'Plateforme PFE', status: 'IN_PROGRESS' }])
      .mockResolvedValueOnce([{ id: 10, title: 'Tests E2E', status: 'BLOCKED', priority: 'HIGH' }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])

    const res = await request(app)
      .post('/api/v1/ai/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({ projectId: 1, mode: 'risk_alerts', message: 'Quels sont les blocages ?' })

    expect(res.status).toBe(200)
    expect(res.body.reply).toContain('Plateforme PFE')
    expect(res.body.suggestedAction).toBeTruthy()
    expect(res.body.suggestedAction.type).toBe('CREATE_TASK')
  })

  it('POST /api/v1/ai/confirm-action forbids STUDENT and allows SUPERVISOR', async () => {
    const studentToken = signToken({ id: 5, email: 'student@pfe.local', role: 'STUDENT' })
    const denied = await request(app)
      .post('/api/v1/ai/confirm-action')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        type: 'CREATE_TASK',
        payload: { projectId: 1, title: 'Tâche IA', priority: 'MEDIUM', status: 'TODO' },
      })
    expect(denied.status).toBe(403)

    const supToken = signToken({ id: 2, email: 'sup@pfe.local', role: 'SUPERVISOR' })
    mockQuery
      .mockResolvedValueOnce([{ id: 1 }])
      .mockResolvedValueOnce({ insertId: 42 })

    const allowed = await request(app)
      .post('/api/v1/ai/confirm-action')
      .set('Authorization', `Bearer ${supToken}`)
      .send({
        type: 'CREATE_TASK',
        payload: { projectId: 1, title: 'Tâche IA', priority: 'MEDIUM', status: 'TODO' },
      })
    expect(allowed.status).toBe(201)
    expect(allowed.body.taskId).toBe(42)
  })
})
