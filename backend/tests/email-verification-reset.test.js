import { createHmac } from 'node:crypto'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import request from 'supertest'
import bcrypt from 'bcryptjs'
import { AppError } from '../src/utils/errors.js'

const mockQuery = vi.fn()
const mockSendVerificationOtpEmail = vi.fn()
const mockSendPasswordReset = vi.fn()
const mockSendPasswordChangedConfirmation = vi.fn()

vi.mock('../src/config/db.js', () => ({
  query: (...args) => mockQuery(...args),
  getPool: vi.fn(),
  runMigrations: vi.fn(),
  closePool: vi.fn(),
}))

vi.mock('../src/services/mailService.js', () => ({
  sendVerificationOtpEmail: (...args) => mockSendVerificationOtpEmail(...args),
  sendPasswordReset: (...args) => mockSendPasswordReset(...args),
  sendPasswordChangedConfirmation: (...args) => mockSendPasswordChangedConfirmation(...args),
}))

const { env } = await import('../src/config/env.js')
const { createApp } = await import('../src/app.js')

function makeOtpHash(email, otp) {
  return createHmac('sha256', env.email.otpSecret)
    .update(`${email.toLowerCase()}:${otp}`)
    .digest('hex')
}

describe('Email OTP Verification & Password Reset API', () => {
  const app = createApp()

  beforeEach(() => {
    mockQuery.mockReset()
    mockSendVerificationOtpEmail.mockReset().mockResolvedValue(undefined)
    mockSendPasswordReset.mockReset().mockResolvedValue(undefined)
    mockSendPasswordChangedConfirmation.mockReset().mockResolvedValue(undefined)
  })

  it('POST /register sends 6-digit OTP email and returns 202 without JWT', async () => {
    mockQuery
      .mockResolvedValueOnce([]) // users check
      .mockResolvedValueOnce([]) // pending check
      .mockResolvedValueOnce({ affectedRows: 1 }) // insert pending

    const res = await request(app).post('/api/v1/auth/register').send({
      firstName: 'Amine',
      lastName: 'Bennani',
      email: 'amine@etu.local',
      password: 'Password123!',
    })

    expect(res.status).toBe(202)
    expect(res.body.requiresVerification).toBe(true)
    expect(res.body.maskedEmail).toBe('am***@etu.local')
    expect(res.body.token).toBeUndefined()
    expect(mockSendVerificationOtpEmail).toHaveBeenCalledTimes(1)
    const sentArgs = mockSendVerificationOtpEmail.mock.calls[0][0]
    expect(sentArgs.to).toBe('amine@etu.local')
    expect(sentArgs.otp).toMatch(/^\d{6}$/)
  })

  it('POST /register returns 502 when SMTP sending fails', async () => {
    mockQuery
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce({ affectedRows: 1 })
    mockSendVerificationOtpEmail.mockRejectedValueOnce(
      new AppError(502, 'Impossible d’envoyer l’e-mail pour le moment.')
    )

    const res = await request(app).post('/api/v1/auth/register').send({
      firstName: 'Amine',
      lastName: 'Bennani',
      email: 'amine@etu.local',
      password: 'Password123!',
    })

    expect(res.status).toBe(502)
  })

  it('POST /verify-email activates STUDENT account and returns JWT for valid OTP', async () => {
    const email = 'amine@etu.local'
    const otp = '482910'
    mockQuery
      .mockResolvedValueOnce([
        {
          id: 7,
          email,
          first_name: 'Amine',
          last_name: 'Bennani',
          password_hash: 'bcrypt-hash',
          otp_hash: makeOtpHash(email, otp),
          expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
          attempts: 0,
          max_attempts: 5,
        },
      ])
      .mockResolvedValueOnce({ affectedRows: 1 }) // atomic claim
      .mockResolvedValueOnce([]) // users check
      .mockResolvedValueOnce({ insertId: 55 }) // insert user
      .mockResolvedValueOnce([
        {
          id: 55,
          first_name: 'Amine',
          last_name: 'Bennani',
          email,
          role: 'STUDENT',
          active: 1,
          email_verified: 1,
          password: 'bcrypt-hash',
          created_at: new Date().toISOString(),
        },
      ])

    const res = await request(app).post('/api/v1/auth/verify-email').send({ email, otp })

    expect(res.status).toBe(201)
    expect(res.body.token).toBeTruthy()
    expect(res.body.user.role).toBe('STUDENT')
    expect(res.body.user.emailVerified).toBe(true)
  })

  it('POST /verify-email increments attempts and rejects wrong OTP', async () => {
    const email = 'amine@etu.local'
    mockQuery
      .mockResolvedValueOnce([
        {
          id: 7,
          email,
          otp_hash: makeOtpHash(email, '123456'),
          expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
          attempts: 1,
          max_attempts: 5,
        },
      ])
      .mockResolvedValueOnce({ affectedRows: 1 })

    const res = await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ email, otp: '000000' })

    expect(res.status).toBe(400)
    expect(res.body.message).toContain('3 tentative(s)')
  })

  it('POST /verify-email rejects expired OTP and max attempts', async () => {
    const email = 'amine@etu.local'
    mockQuery.mockResolvedValueOnce([
      {
        id: 7,
        email,
        otp_hash: makeOtpHash(email, '123456'),
        expires_at: new Date(Date.now() - 60 * 1000).toISOString(),
        attempts: 0,
        max_attempts: 5,
      },
    ])

    const expiredRes = await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ email, otp: '123456' })
    expect(expiredRes.status).toBe(400)
    expect(expiredRes.body.message).toContain('expiré')

    mockQuery.mockResolvedValueOnce([
      {
        id: 7,
        email,
        otp_hash: makeOtpHash(email, '123456'),
        expires_at: new Date(Date.now() + 60 * 1000).toISOString(),
        attempts: 5,
        max_attempts: 5,
      },
    ])

    const maxRes = await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ email, otp: '123456' })
    expect(maxRes.status).toBe(429)
  })

  it('POST /verify-email handles concurrent consumption safely (409)', async () => {
    const email = 'amine@etu.local'
    const otp = '654321'
    mockQuery
      .mockResolvedValueOnce([
        {
          id: 7,
          email,
          otp_hash: makeOtpHash(email, otp),
          expires_at: new Date(Date.now() + 60 * 1000).toISOString(),
          attempts: 0,
          max_attempts: 5,
        },
      ])
      .mockResolvedValueOnce({ affectedRows: 0 }) // already consumed by concurrent request

    const res = await request(app).post('/api/v1/auth/verify-email').send({ email, otp })
    expect(res.status).toBe(409)
  })

  it('POST /resend-verification enforces cooldown and sends new OTP when allowed', async () => {
    const email = 'amine@etu.local'
    mockQuery
      .mockResolvedValueOnce([]) // users check
      .mockResolvedValueOnce([
        {
          id: 7,
          first_name: 'Amine',
          last_sent_at: new Date(Date.now() - 10 * 1000).toISOString(),
        },
      ])

    const cooldownRes = await request(app)
      .post('/api/v1/auth/resend-verification')
      .send({ email })
    expect(cooldownRes.status).toBe(429)

    mockQuery
      .mockResolvedValueOnce([]) // users check
      .mockResolvedValueOnce([
        {
          id: 7,
          first_name: 'Amine',
          last_sent_at: new Date(Date.now() - 120 * 1000).toISOString(),
        },
      ])
      .mockResolvedValueOnce({ affectedRows: 1 })

    const okRes = await request(app).post('/api/v1/auth/resend-verification').send({ email })
    expect(okRes.status).toBe(200)
    expect(mockSendVerificationOtpEmail).toHaveBeenCalledTimes(1)
  })

  it('POST /login blocks pending unverified registration with 403', async () => {
    mockQuery
      .mockResolvedValueOnce([]) // users
      .mockResolvedValueOnce([{ id: 7 }]) // email_verifications

    const res = await request(app).post('/api/v1/auth/login').send({
      email: 'amine@etu.local',
      password: 'Password123!',
    })

    expect(res.status).toBe(403)
    expect(res.body.message).toContain('vérifiée')
  })

  it('POST /forgot-password returns generic 200 and skips Google-only accounts', async () => {
    mockQuery.mockResolvedValueOnce([
      { id: 12, active: 1, password: null, email_verified: 1 },
    ])

    const googleOnlyRes = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'google@gmail.com' })

    expect(googleOnlyRes.status).toBe(200)
    expect(mockSendPasswordReset).not.toHaveBeenCalled()

    mockQuery
      .mockResolvedValueOnce([{ id: 5, active: 1, password: 'hash', email_verified: 1 }])
      .mockResolvedValueOnce([]) // recent check
      .mockResolvedValueOnce({ affectedRows: 1 }) // invalidate old tokens
      .mockResolvedValueOnce({ insertId: 1 }) // insert new token

    const classicRes = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'classic@pfe.local' })

    expect(classicRes.status).toBe(200)
    expect(classicRes.body.token).toBeUndefined()
    expect(mockSendPasswordReset).toHaveBeenCalledTimes(1)
  })

  it('POST /reset-password updates password, increments token_version and sends confirmation', async () => {
    const token = 'a'.repeat(64)
    mockQuery
      .mockResolvedValueOnce([{ id: 9, user_id: 5 }])
      .mockResolvedValueOnce({ affectedRows: 1 }) // claim token
      .mockResolvedValueOnce([
        { id: 5, first_name: 'Salma', email: 'salma@pfe.local', active: 1, password: 'old' },
      ])
      .mockResolvedValueOnce({ affectedRows: 1 }) // update password + token_version
      .mockResolvedValueOnce({ affectedRows: 1 }) // invalidate remaining tokens

    const res = await request(app).post('/api/v1/auth/reset-password').send({
      token,
      password: 'NewPassword123!',
    })

    expect(res.status).toBe(204)
    const updateCall = mockQuery.mock.calls.find((c) =>
      String(c[0]).includes('token_version = token_version + 1')
    )
    expect(updateCall).toBeTruthy()
    const newHash = updateCall[1][0]
    expect(await bcrypt.compare('NewPassword123!', newHash)).toBe(true)
    expect(mockSendPasswordChangedConfirmation).toHaveBeenCalledTimes(1)
  })

  it('POST /reset-password rejects invalid or reused token with 400', async () => {
    mockQuery.mockResolvedValueOnce([])

    const res = await request(app).post('/api/v1/auth/reset-password').send({
      token: 'expired-or-reused-token',
      password: 'NewPassword123!',
    })

    expect(res.status).toBe(400)
    expect(res.body.message).toContain('invalide ou expiré')
  })
})
