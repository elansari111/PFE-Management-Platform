import { describe, it, expect, vi, beforeEach } from 'vitest'
import request from 'supertest'
import bcrypt from 'bcryptjs'

const mockQuery = vi.fn()

vi.mock('../src/config/db.js', () => ({
  query: (...args) => mockQuery(...args),
  getPool: vi.fn(),
  runMigrations: vi.fn(),
  closePool: vi.fn(),
}))

vi.mock('../src/services/mailService.js', () => ({
  sendVerificationOtpEmail: vi.fn().mockResolvedValue(undefined),
  sendPasswordReset: vi.fn().mockResolvedValue(undefined),
  sendPasswordChangedConfirmation: vi.fn().mockResolvedValue(undefined),
}))

const { createApp } = await import('../src/app.js')
const { signToken } = await import('../src/middleware/auth.js')

describe('Auth API (/api/v1/auth)', () => {
  const app = createApp()

  beforeEach(() => {
    mockQuery.mockReset()
  })

  it('POST /api/v1/auth/register initiates OTP email verification without issuing JWT', async () => {
    mockQuery
      .mockResolvedValueOnce([]) // users email check
      .mockResolvedValueOnce([]) // pending email_verifications check
      .mockResolvedValueOnce({ affectedRows: 1 }) // upsert email_verifications

    const res = await request(app).post('/api/v1/auth/register').send({
      firstName: 'Salma',
      lastName: 'Test',
      email: 'salma@pfe.local',
      password: 'Password123!',
    })

    expect(res.status).toBe(202)
    expect(res.body.requiresVerification).toBe(true)
    expect(res.body.token).toBeUndefined()
    expect(res.body.otp).toBeUndefined()
  })

  it('POST /api/v1/auth/register returns 409 on duplicate email', async () => {
    mockQuery.mockResolvedValueOnce([{ id: 1 }])

    const res = await request(app).post('/api/v1/auth/register').send({
      firstName: 'Salma',
      lastName: 'Test',
      email: 'salma@pfe.local',
      password: 'Password123!',
    })

    expect(res.status).toBe(409)
  })

  it('POST /api/v1/auth/login returns 200 with valid credentials', async () => {
    const hash = await bcrypt.hash('Password123!', 10)
    mockQuery.mockResolvedValueOnce([
      {
        id: 2,
        first_name: 'Admin',
        last_name: 'Demo',
        email: 'admin@pfe.local',
        password: hash,
        role: 'ADMIN',
        active: 1,
        created_at: new Date().toISOString(),
      },
    ])

    const res = await request(app).post('/api/v1/auth/login').send({
      email: 'admin@pfe.local',
      password: 'Password123!',
    })

    expect(res.status).toBe(200)
    expect(res.body.token).toBeTruthy()
    expect(res.body.user.email).toBe('admin@pfe.local')
  })

  it('POST /api/v1/auth/login returns 401 on wrong password', async () => {
    const hash = await bcrypt.hash('Password123!', 10)
    mockQuery.mockResolvedValueOnce([
      {
        id: 2,
        email: 'admin@pfe.local',
        password: hash,
        role: 'ADMIN',
        active: 1,
      },
    ])

    const res = await request(app).post('/api/v1/auth/login').send({
      email: 'admin@pfe.local',
      password: 'WrongPassword!',
    })

    expect(res.status).toBe(401)
  })

  it('PUT /api/v1/auth/me updates profile for authenticated user', async () => {
    const token = signToken({ id: 5, email: 'user@pfe.local', role: 'STUDENT' })
    mockQuery
      .mockResolvedValueOnce({ affectedRows: 1 })
      .mockResolvedValueOnce([
        {
          id: 5,
          first_name: 'Nouveau',
          last_name: 'Nom',
          email: 'user@pfe.local',
          role: 'STUDENT',
          active: 1,
          created_at: new Date().toISOString(),
        },
      ])

    const res = await request(app)
      .put('/api/v1/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ firstName: 'Nouveau', lastName: 'Nom' })

    expect(res.status).toBe(200)
    expect(res.body.firstName).toBe('Nouveau')
    expect(res.body.lastName).toBe('Nom')
  })

  it('PUT /api/v1/auth/me/password returns 204 when current password matches', async () => {
    const hash = await bcrypt.hash('OldPass123!', 10)
    const token = signToken({ id: 5, email: 'user@pfe.local', role: 'STUDENT' })
    mockQuery
      .mockResolvedValueOnce([{ id: 5, password: hash }])
      .mockResolvedValueOnce({ affectedRows: 1 })

    const res = await request(app)
      .put('/api/v1/auth/me/password')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: 'OldPass123!', newPassword: 'NewPass123!' })

    expect(res.status).toBe(204)
  })
})
