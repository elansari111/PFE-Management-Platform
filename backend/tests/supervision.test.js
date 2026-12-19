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

describe('Supervision API (/api/v1/supervision)', () => {
  const app = createApp()

  beforeEach(() => {
    mockQuery.mockReset()
  })

  it('GET /api/v1/supervision/supervisors returns supervisors directory', async () => {
    const token = signToken({ id: 5, email: 'student@pfe.local', role: 'STUDENT' })
    mockQuery.mockResolvedValueOnce([
      {
        id: 2,
        first_name: 'Encadrant',
        last_name: 'Demo',
        email: 'supervisor@pfe.local',
        role: 'SUPERVISOR',
        active: 1,
        projects_count: 3,
        meetings_count: 2,
      },
    ])

    const res = await request(app)
      .get('/api/v1/supervision/supervisors')
      .set('Authorization', `Bearer ${token}`)

    expect(res.status).toBe(200)
    expect(res.body).toHaveLength(1)
    expect(res.body[0].email).toBe('supervisor@pfe.local')
    expect(res.body[0].projectsCount).toBe(3)
  })

  it('POST /api/v1/supervision/meetings forbids STUDENT and allows SUPERVISOR', async () => {
    const studentToken = signToken({ id: 5, email: 'student@pfe.local', role: 'STUDENT' })
    const denied = await request(app)
      .post('/api/v1/supervision/meetings')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        projectId: 1,
        title: 'Point suivi',
        scheduledAt: '2026-12-20T10:00',
      })
    expect(denied.status).toBe(403)

    const supToken = signToken({ id: 2, email: 'sup@pfe.local', role: 'SUPERVISOR' })
    mockQuery
      .mockResolvedValueOnce([{ id: 1, title: 'Projet PFE' }]) // project
      .mockResolvedValueOnce({ insertId: 15 }) // insert meeting
      .mockResolvedValueOnce([{ user_id: 5 }]) // members
      .mockResolvedValueOnce({ insertId: 88 }) // notification
      .mockResolvedValueOnce([
        {
          id: 15,
          project_id: 1,
          project_title: 'Projet PFE',
          supervisor_id: 2,
          supervisor_first_name: 'Encadrant',
          supervisor_last_name: 'Demo',
          title: 'Point suivi',
          meeting_type: 'FOLLOW_UP',
          scheduled_at: '2026-12-20 10:00:00',
          location: 'Salle B1',
          notes: null,
          status: 'SCHEDULED',
          created_at: new Date().toISOString(),
        },
      ])

    const res = await request(app)
      .post('/api/v1/supervision/meetings')
      .set('Authorization', `Bearer ${supToken}`)
      .send({
        projectId: 1,
        title: 'Point suivi',
        meetingType: 'FOLLOW_UP',
        scheduledAt: '2026-12-20T10:00',
        location: 'Salle B1',
      })

    expect(res.status).toBe(201)
    expect(res.body.title).toBe('Point suivi')
    expect(res.body.status).toBe('SCHEDULED')
  })

  it('POST /api/v1/supervision/evaluations creates evaluation and notifies members', async () => {
    const supToken = signToken({ id: 2, email: 'sup@pfe.local', role: 'SUPERVISOR' })
    mockQuery
      .mockResolvedValueOnce([{ id: 1, title: 'Projet PFE' }])
      .mockResolvedValueOnce({ insertId: 4 })
      .mockResolvedValueOnce([{ user_id: 5 }])
      .mockResolvedValueOnce({ insertId: 89 })
      .mockResolvedValueOnce([
        {
          id: 4,
          project_id: 1,
          project_title: 'Projet PFE',
          evaluator_id: 2,
          evaluator_first_name: 'Encadrant',
          evaluator_last_name: 'Demo',
          score: 17.5,
          comments: 'Excellent travail',
          evaluated_at: new Date().toISOString(),
        },
      ])

    const res = await request(app)
      .post('/api/v1/supervision/evaluations')
      .set('Authorization', `Bearer ${supToken}`)
      .send({
        projectId: 1,
        score: 17.5,
        comments: 'Excellent travail',
      })

    expect(res.status).toBe(201)
    expect(res.body.score).toBe(17.5)
  })
})
