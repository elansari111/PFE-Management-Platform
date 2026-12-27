import { describe, it, expect, vi, beforeEach } from 'vitest'
import request from 'supertest'
import { UnauthorizedError } from '../src/utils/errors.js'

const mockQuery = vi.fn()
const mockVerifyGoogleIdToken = vi.fn()

vi.mock('../src/config/db.js', () => ({
  query: (...args) => mockQuery(...args),
  getPool: vi.fn(),
  runMigrations: vi.fn(),
  closePool: vi.fn(),
}))

vi.mock('../src/config/firebase.js', () => ({
  verifyGoogleIdToken: (...args) => mockVerifyGoogleIdToken(...args),
  getFirebaseApp: vi.fn(),
  getFirebaseAuth: vi.fn(),
}))

const { createApp } = await import('../src/app.js')
const { signToken } = await import('../src/middleware/auth.js')

describe('Google Auth API (/api/v1/auth/google)', () => {
  const app = createApp()

  beforeEach(() => {
    mockQuery.mockReset()
    mockVerifyGoogleIdToken.mockReset()
  })

  it('POST /api/v1/auth/google creates a new STUDENT account when user does not exist', async () => {
    mockVerifyGoogleIdToken.mockResolvedValueOnce({
      uid: 'firebase-uid-123',
      email: 'nouveau.etudiant@gmail.com',
      emailVerified: true,
      name: 'Yassine Ansari',
      picture: 'https://lh3.googleusercontent.com/avatar.png',
      provider: 'google.com',
    })

    mockQuery
      .mockResolvedValueOnce([]) // lookup by firebase_uid
      .mockResolvedValueOnce([]) // lookup by email
      .mockResolvedValueOnce({ insertId: 42 }) // insert
      .mockResolvedValueOnce([
        {
          id: 42,
          first_name: 'Yassine',
          last_name: 'Ansari',
          email: 'nouveau.etudiant@gmail.com',
          password: null,
          role: 'STUDENT',
          active: 1,
          firebase_uid: 'firebase-uid-123',
          avatar_url: 'https://lh3.googleusercontent.com/avatar.png',
          created_at: new Date().toISOString(),
        },
      ])

    const res = await request(app)
      .post('/api/v1/auth/google')
      .send({ idToken: 'valid-firebase-id-token-1234567890' })

    expect(res.status).toBe(200)
    expect(res.body.token).toBeTruthy()
    expect(res.body.tokenType).toBe('Bearer')
    expect(res.body.user.role).toBe('STUDENT')
    expect(res.body.user.hasGoogleLinked).toBe(true)
    expect(res.body.user.hasPassword).toBe(false)
    expect(res.body.user.avatarUrl).toBe('https://lh3.googleusercontent.com/avatar.png')
  })

  it('POST /api/v1/auth/google logs in existing Google user and preserves role', async () => {
    mockVerifyGoogleIdToken.mockResolvedValueOnce({
      uid: 'firebase-uid-admin',
      email: 'admin@pfe.local',
      emailVerified: true,
      name: 'Admin PFE',
      picture: 'https://lh3.googleusercontent.com/admin.png',
      provider: 'google.com',
    })

    mockQuery.mockResolvedValueOnce([
      {
        id: 1,
        first_name: 'Admin',
        last_name: 'PFE',
        email: 'admin@pfe.local',
        password: 'hashed-password',
        role: 'ADMIN',
        active: 1,
        firebase_uid: 'firebase-uid-admin',
        avatar_url: 'https://lh3.googleusercontent.com/admin.png',
        created_at: new Date().toISOString(),
      },
    ])

    const res = await request(app)
      .post('/api/v1/auth/google')
      .send({ idToken: 'valid-firebase-id-token-1234567890' })

    expect(res.status).toBe(200)
    expect(res.body.user.role).toBe('ADMIN')
    expect(res.body.user.hasGoogleLinked).toBe(true)
    expect(res.body.user.hasPassword).toBe(true)
  })

  it('POST /api/v1/auth/google returns 409 when email already belongs to a classic account', async () => {
    mockVerifyGoogleIdToken.mockResolvedValueOnce({
      uid: 'firebase-uid-new',
      email: 'supervisor@pfe.local',
      emailVerified: true,
      name: 'Supervisor Classic',
      picture: null,
      provider: 'google.com',
    })

    mockQuery
      .mockResolvedValueOnce([]) // lookup by firebase_uid
      .mockResolvedValueOnce([
        {
          id: 3,
          email: 'supervisor@pfe.local',
          password: 'hashed-password',
          role: 'SUPERVISOR',
          active: 1,
          firebase_uid: null,
        },
      ])

    const res = await request(app)
      .post('/api/v1/auth/google')
      .send({ idToken: 'valid-firebase-id-token-1234567890' })

    expect(res.status).toBe(409)
    expect(res.body.message).toContain('associez votre compte Google')
  })

  it('POST /api/v1/auth/google returns 401 for disabled user', async () => {
    mockVerifyGoogleIdToken.mockResolvedValueOnce({
      uid: 'firebase-uid-disabled',
      email: 'blocked@pfe.local',
      emailVerified: true,
      name: 'Blocked User',
      picture: null,
      provider: 'google.com',
    })

    mockQuery.mockResolvedValueOnce([
      {
        id: 9,
        email: 'blocked@pfe.local',
        role: 'STUDENT',
        active: 0,
        firebase_uid: 'firebase-uid-disabled',
      },
    ])

    const res = await request(app)
      .post('/api/v1/auth/google')
      .send({ idToken: 'valid-firebase-id-token-1234567890' })

    expect(res.status).toBe(401)
    expect(res.body.token).toBeUndefined()
  })

  it('POST /api/v1/auth/google rejects invalid or revoked Firebase token', async () => {
    mockVerifyGoogleIdToken.mockRejectedValueOnce(
      new UnauthorizedError('Jeton Google invalide ou non reconnu.')
    )

    const res = await request(app)
      .post('/api/v1/auth/google')
      .send({ idToken: 'invalid-firebase-id-token-1234567890' })

    expect(res.status).toBe(401)
  })

  it('POST /api/v1/auth/google/link links Google account for authenticated user', async () => {
    const token = signToken({ id: 3, email: 'supervisor@pfe.local', role: 'SUPERVISOR' })

    mockVerifyGoogleIdToken.mockResolvedValueOnce({
      uid: 'firebase-uid-sup',
      email: 'supervisor@pfe.local',
      emailVerified: true,
      name: 'Supervisor PFE',
      picture: 'https://lh3.googleusercontent.com/sup.png',
      provider: 'google.com',
    })

    mockQuery
      .mockResolvedValueOnce([
        {
          id: 3,
          first_name: 'Supervisor',
          last_name: 'PFE',
          email: 'supervisor@pfe.local',
          password: 'hashed-password',
          role: 'SUPERVISOR',
          active: 1,
          firebase_uid: null,
          avatar_url: null,
          created_at: new Date().toISOString(),
        },
      ])
      .mockResolvedValueOnce([]) // firebase_uid not used by another user
      .mockResolvedValueOnce({ affectedRows: 1 })
      .mockResolvedValueOnce([
        {
          id: 3,
          first_name: 'Supervisor',
          last_name: 'PFE',
          email: 'supervisor@pfe.local',
          password: 'hashed-password',
          role: 'SUPERVISOR',
          active: 1,
          firebase_uid: 'firebase-uid-sup',
          avatar_url: 'https://lh3.googleusercontent.com/sup.png',
          created_at: new Date().toISOString(),
        },
      ])

    const res = await request(app)
      .post('/api/v1/auth/google/link')
      .set('Authorization', `Bearer ${token}`)
      .send({ idToken: 'valid-firebase-id-token-1234567890' })

    expect(res.status).toBe(200)
    expect(res.body.role).toBe('SUPERVISOR')
    expect(res.body.hasGoogleLinked).toBe(true)
  })

  it('POST /api/v1/auth/login rejects classic password login on Google-only account', async () => {
    mockQuery.mockResolvedValueOnce([
      {
        id: 42,
        email: 'nouveau.etudiant@gmail.com',
        password: null,
        role: 'STUDENT',
        active: 1,
        firebase_uid: 'firebase-uid-123',
      },
    ])

    const res = await request(app).post('/api/v1/auth/login').send({
      email: 'nouveau.etudiant@gmail.com',
      password: 'AnyPassword123!',
    })

    expect(res.status).toBe(401)
    expect(res.body.message).toContain('Google')
  })
})
