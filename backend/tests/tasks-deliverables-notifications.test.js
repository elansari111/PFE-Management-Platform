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

describe('Tasks, Deliverables, Users, Notifications & Actuator', () => {
  const app = createApp()

  beforeEach(() => {
    mockQuery.mockReset()
  })

  it('GET /actuator/health returns UP when DB responds', async () => {
    mockQuery.mockResolvedValueOnce([{ 1: 1 }])
    const res = await request(app).get('/actuator/health')
    expect(res.status).toBe(200)
    expect(res.body.status).toBe('UP')
  })

  it('GET /actuator/prometheus returns Prometheus metrics', async () => {
    const res = await request(app).get('/actuator/prometheus')
    expect(res.status).toBe(200)
    expect(res.text).toContain('http_server_requests_seconds')
  })

  it('GET /v3/api-docs returns OpenAPI 3 specification', async () => {
    const res = await request(app).get('/v3/api-docs')
    expect(res.status).toBe(200)
    expect(res.body.openapi).toBe('3.0.3')
  })

  it('POST /api/v1/tasks creates task and notifies assignee', async () => {
    const token = signToken({ id: 2, email: 'sup@pfe.local', role: 'SUPERVISOR' })
    mockQuery
      .mockResolvedValueOnce([{ id: 1, title: 'Projet PFE' }]) // project
      .mockResolvedValueOnce([{ id: 5 }]) // assignee user
      .mockResolvedValueOnce({ insertId: 12 }) // insert task
      .mockResolvedValueOnce({ insertId: 50 }) // insert notification
      .mockResolvedValueOnce([
        {
          id: 12,
          title: 'Rédiger cahier des charges',
          description: null,
          status: 'TODO',
          priority: 'HIGH',
          due_date: null,
          project_id: 1,
          project_title: 'Projet PFE',
          assigned_to: 5,
          assignee_first_name: 'Ali',
          assignee_last_name: 'Ben',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ])

    const res = await request(app)
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Rédiger cahier des charges',
        priority: 'HIGH',
        projectId: 1,
        assignedToId: 5,
      })

    expect(res.status).toBe(201)
    expect(res.body.assignedTo.fullName).toBe('Ali Ben')
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO notifications'),
      expect.arrayContaining([5, 'TASK_ASSIGNED'])
    )
  })

  it('PATCH /api/v1/deliverables/:id/review approves deliverable and notifies author', async () => {
    const token = signToken({ id: 2, email: 'sup@pfe.local', role: 'SUPERVISOR' })
    mockQuery
      .mockResolvedValueOnce([{ id: 4, title: 'Rapport Final', created_by: 5 }])
      .mockResolvedValueOnce({ affectedRows: 1 }) // update
      .mockResolvedValueOnce({ insertId: 51 }) // notification
      .mockResolvedValueOnce([
        {
          id: 4,
          title: 'Rapport Final',
          description: null,
          type: 'RAPPORT_FINAL',
          version: 1,
          status: 'APPROVED',
          original_filename: 'rapport.pdf',
          content_type: 'application/pdf',
          file_size: 1024,
          comment: 'Très bien',
          submission_date: new Date().toISOString(),
          project_id: 1,
          project_title: 'Projet PFE',
          created_by: 5,
          creator_first_name: 'Ali',
          creator_last_name: 'Ben',
          reviewed_by: 2,
          reviewer_first_name: 'Encadrant',
          reviewer_last_name: 'Demo',
          reviewed_at: new Date().toISOString(),
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ])

    const res = await request(app)
      .patch('/api/v1/deliverables/4/review')
      .set('Authorization', `Bearer ${token}`)
      .send({ status: 'APPROVED', comment: 'Très bien' })

    expect(res.status).toBe(200)
    expect(res.body.status).toBe('APPROVED')
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO notifications'),
      expect.arrayContaining([5, 'DELIVERABLE_REVIEWED'])
    )
  })

  it('GET /api/v1/notifications & unread-count work for authenticated user', async () => {
    const token = signToken({ id: 5, email: 'ali@pfe.local', role: 'STUDENT' })
    mockQuery.mockResolvedValueOnce([
      {
        id: 1,
        type: 'TASK_ASSIGNED',
        title: 'Nouvelle tâche assignée',
        message: 'Test',
        read_at: null,
        created_at: new Date().toISOString(),
      },
    ])

    const listRes = await request(app)
      .get('/api/v1/notifications?unreadOnly=true')
      .set('Authorization', `Bearer ${token}`)

    expect(listRes.status).toBe(200)
    expect(listRes.body).toHaveLength(1)
    expect(listRes.body[0].read).toBe(false)

    mockQuery.mockResolvedValueOnce([]) // aucune deadline proche
    mockQuery.mockResolvedValueOnce([{ count: 3 }])
    const countRes = await request(app)
      .get('/api/v1/notifications/unread-count')
      .set('Authorization', `Bearer ${token}`)

    expect(countRes.status).toBe(200)
    expect(countRes.body.count).toBe(3)
  })

  it('GET /api/v1/users denies STUDENT and allows ADMIN', async () => {
    const studentToken = signToken({ id: 5, email: 'ali@pfe.local', role: 'STUDENT' })
    const denied = await request(app)
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${studentToken}`)
    expect(denied.status).toBe(403)

    const adminToken = signToken({ id: 1, email: 'admin@pfe.local', role: 'ADMIN' })
    mockQuery.mockResolvedValueOnce([{ total: 1 }]).mockResolvedValueOnce([
      {
        id: 1,
        first_name: 'Admin',
        last_name: 'PFE',
        email: 'admin@pfe.local',
        role: 'ADMIN',
        active: 1,
        created_at: new Date().toISOString(),
      },
    ])

    const allowed = await request(app)
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
    expect(allowed.status).toBe(200)
    expect(allowed.body.content[0].email).toBe('admin@pfe.local')
  })
})
