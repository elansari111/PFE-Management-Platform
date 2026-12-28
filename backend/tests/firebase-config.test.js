import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockInitializeApp = vi.fn()
const mockCert = vi.fn((cfg) => ({ type: 'cert', ...cfg }))
const mockApplicationDefault = vi.fn(() => ({ type: 'adc' }))
const mockGetApps = vi.fn(() => [])
const mockGetApp = vi.fn()
const mockExistsSync = vi.fn(() => true)

vi.mock('node:fs', () => ({
  default: {
    existsSync: (...args) => mockExistsSync(...args),
  },
}))

vi.mock('firebase-admin/app', () => ({
  initializeApp: (...args) => mockInitializeApp(...args),
  cert: (...args) => mockCert(...args),
  applicationDefault: (...args) => mockApplicationDefault(...args),
  getApps: () => mockGetApps(),
  getApp: () => mockGetApp(),
}))

vi.mock('firebase-admin/auth', () => ({
  getAuth: vi.fn(() => ({})),
}))

const { env } = await import('../src/config/env.js')
const { getFirebaseApp, resetFirebaseAppForTests } = await import('../src/config/firebase.js')

describe('Firebase Admin Initialization Modes', () => {
  beforeEach(() => {
    resetFirebaseAppForTests()
    mockInitializeApp.mockReset().mockReturnValue({ options: { projectId: 'pfe-platform-85550' } })
    mockCert.mockClear()
    mockApplicationDefault.mockClear()
    mockGetApps.mockReset().mockReturnValue([])
    mockExistsSync.mockReset().mockReturnValue(true)

    env.firebase.projectId = 'pfe-platform-85550'
    env.firebase.clientEmail = ''
    env.firebase.privateKey = ''
    env.firebase.credentialsPath = ''
  })

  it('initializes with cert() and normalizes escaped \\n when server env vars are set', () => {
    env.firebase.clientEmail = 'firebase-adminsdk@pfe-platform-85550.iam.gserviceaccount.com'
    env.firebase.privateKey = '"-----BEGIN PRIVATE KEY-----\\nABC\\n-----END PRIVATE KEY-----\\n"'
    env.firebase.credentialsPath = '/nonexistent/local.json'

    getFirebaseApp()

    expect(mockExistsSync).not.toHaveBeenCalled()
    expect(mockCert).toHaveBeenCalledWith({
      projectId: 'pfe-platform-85550',
      clientEmail: 'firebase-adminsdk@pfe-platform-85550.iam.gserviceaccount.com',
      privateKey: '-----BEGIN PRIVATE KEY-----\nABC\n-----END PRIVATE KEY-----\n',
    })
    expect(mockInitializeApp).toHaveBeenCalledTimes(1)
  })

  it('throws 503 when server credentials are partially configured', () => {
    env.firebase.clientEmail = 'firebase-adminsdk@pfe-platform-85550.iam.gserviceaccount.com'
    env.firebase.privateKey = ''

    expect(() => getFirebaseApp()).toThrowError(/Configuration Firebase Admin incomplète/i)
    expect(mockInitializeApp).not.toHaveBeenCalled()
  })

  it('throws 503 when cert() throws on invalid private key', () => {
    env.firebase.clientEmail = 'firebase-adminsdk@pfe-platform-85550.iam.gserviceaccount.com'
    env.firebase.privateKey = 'invalid-key'
    mockCert.mockImplementationOnce(() => {
      throw new Error('Invalid PEM')
    })

    expect(() => getFirebaseApp()).toThrowError(/Impossible d’initialiser Firebase Admin SDK/i)
  })

  it('falls back to applicationDefault() for local development', () => {
    env.firebase.credentialsPath = 'C:/Users/MSI/firebase-keys/firebase-admin.json'
    mockExistsSync.mockReturnValue(true)

    getFirebaseApp()

    expect(mockExistsSync).toHaveBeenCalledWith('C:/Users/MSI/firebase-keys/firebase-admin.json')
    expect(mockApplicationDefault).toHaveBeenCalledTimes(1)
    expect(mockInitializeApp).toHaveBeenCalledTimes(1)
  })

  it('throws 503 when local GOOGLE_APPLICATION_CREDENTIALS file does not exist', () => {
    env.firebase.credentialsPath = 'C:/missing/firebase-admin.json'
    mockExistsSync.mockReturnValue(false)

    expect(() => getFirebaseApp()).toThrowError(/introuvables ou inaccessibles/i)
    expect(mockInitializeApp).not.toHaveBeenCalled()
  })
})
