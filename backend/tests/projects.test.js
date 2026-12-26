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

describe('Projects & Members API (/api/v1/projects)', () => {
  const app = createApp()

  beforeEach(() => {
    mockQuery.mockReset()
  })

  it('GET /api/v1/projects is public and returns PageResponse', async () => {
    mockQuery
      .mockResolvedValueOnce([{ total: 1 }])
      .mockResolvedValueOnce([
        {
          id: 1,
          title: 'Plateforme PFE',
          description: 'Desc',
          status: 'IN_PROGRESS',
          start_date: '2026-01-01',
          end_date: '2026-06-01',
          members_count: 2,
          tasks_count: 4,
          deliverables_count: 1,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ])

    const res = await request(app).get('/api/v1/projects')
    expect(res.status).toBe(200)
    expect(res.body.totalElements).toBe(1)
    expect(res.body.content[0].title).toBe('Plateforme PFE')
  })

  it('POST /api/v1/projects returns 401 when unauthenticated', async () => {
    const res = await request(app).post('/api/v1/projects').send({
      title: 'Nouveau Projet',
    })
    expect(res.status).toBe(401)
  })

  it('POST /api/v1/projects returns 403 for STUDENT role', async () => {
    const token = signToken({ id: 3, email: 'student@pfe.local', role: 'STUDENT' })
    const res = await request(app)
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'Nouveau Projet' })
    expect(res.status).toBe(403)
  })

  it('POST /api/v1/projects returns 201 for SUPERVISOR role', async () => {
    const token = signToken({ id: 2, email: 'sup@pfe.local', role: 'SUPERVISOR' })
    mockQuery
      .mockResolvedValueOnce([]) // duplicate title check
      .mockResolvedValueOnce({ insertId: 7 }) // insert
      .mockResolvedValueOnce([
        {
          id: 7,
          title: 'Projet IA',
          description: 'Description IA',
          status: 'PROPOSED',
          start_date: null,
          end_date: null,
          members_count: 0,
          tasks_count: 0,
          deliverables_count: 0,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ])

    const res = await request(app)
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'Projet IA', description: 'Description IA' })

    expect(res.status).toBe(201)
    expect(res.body.id).toBe(7)
    expect(res.body.title).toBe('Projet IA')
  })

  it('POST /api/v1/projects/:projectId/members adds member and creates notification', async () => {
    const token = signToken({ id: 1, email: 'admin@pfe.local', role: 'ADMIN' })
    mockQuery
      .mockResolvedValueOnce([{ id: 7, title: 'Projet IA' }]) // project exists
      .mockResolvedValueOnce([{ id: 5, first_name: 'Ali', last_name: 'Ben' }]) // user exists
      .mockResolvedValueOnce([]) // not already member
      .mockResolvedValueOnce({ insertId: 1 }) // insert project_members
      .mockResolvedValueOnce({ insertId: 99 }) // insert notification
      .mockResolvedValueOnce([
        {
          user_id: 5,
          first_name: 'Ali',
          last_name: 'Ben',
          email: 'ali@pfe.local',
          role: 'STUDENT',
          joined_at: new Date().toISOString(),
        },
      ])

    const res = await request(app)
      .post('/api/v1/projects/7/members')
      .set('Authorization', `Bearer ${token}`)
      .send({ userId: 5 })

    expect(res.status).toBe(201)
    expect(res.body.userId).toBe(5)
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO notifications'),
      expect.arrayContaining([5, 'PROJECT_MEMBER_ADDED'])
    )
  })

  it('POST /api/v1/projects/:projectId/join returns 409 if STUDENT already has a project', async () => {
    const token = signToken({ id: 5, email: 'student@pfe.local', role: 'STUDENT' })
    mockQuery
      .mockResolvedValueOnce([{ id: 8, title: 'Projet 2' }]) // project exists
      .mockResolvedValueOnce([{ project_id: 7 }]) // already member of project 7

    const res = await request(app)
      .post('/api/v1/projects/8/join')
      .set('Authorization', `Bearer ${token}`)

    expect(res.status).toBe(409)
  })
})
