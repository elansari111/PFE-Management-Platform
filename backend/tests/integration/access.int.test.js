// Tests d'intégration : vraie base MySQL (lancés seulement si INTEGRATION=1)
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../../src/app.js'
import { closePool, runMigrations } from '../../src/config/db.js'

const app = createApp()
const stamp = Date.now()

async function login(email) {
  const res = await request(app).post('/api/v1/auth/login').send({ email, password: 'Password123!' })
  expect(res.status).toBe(200)
  return { token: `Bearer ${res.body.token}`, id: res.body.user.id }
}

describe.skipIf(!process.env.INTEGRATION)('Intégration API + MySQL', () => {
  let student, supervisor, admin, outsider, projectId, taskId

  beforeAll(async () => {
    await runMigrations()
    student = await login('student@pfe.local')
    supervisor = await login('supervisor@pfe.local')
    admin = await login('admin@pfe.local')

    const email = `int${stamp}@pfe.local`
    await request(app)
      .post('/api/v1/users')
      .set('Authorization', admin.token)
      .send({
        firstName: 'Test',
        lastName: 'Externe',
        email,
        password: 'Password123!',
        role: 'STUDENT',
      })
      .expect(201)
    outsider = await login(email)

    const project = await request(app)
      .post('/api/v1/projects')
      .set('Authorization', supervisor.token)
      .send({ title: `Integration ${stamp}`, description: 'Projet de test' })
      .expect(201)
    projectId = project.body.id

    await request(app)
      .post(`/api/v1/projects/${projectId}/members`)
      .set('Authorization', admin.token)
      .send({ userId: student.id })
      .expect(201)

    const task = await request(app)
      .post('/api/v1/tasks')
      .set('Authorization', supervisor.token)
      .send({ title: 'Tache de test', projectId, assignedToId: student.id })
      .expect(201)
    taskId = task.body.id
  })

  afterAll(async () => {
    await closePool()
  })

  it('un membre peut changer le statut de sa tâche', async () => {
    const res = await request(app)
      .patch(`/api/v1/tasks/${taskId}/status`)
      .set('Authorization', student.token)
      .send({ status: 'DONE' })
    expect(res.status).toBe(200)
    expect(res.body.status).toBe('DONE')
  })

  it('un étudiant extérieur est refusé', async () => {
    const res = await request(app)
      .patch(`/api/v1/tasks/${taskId}/status`)
      .set('Authorization', outsider.token)
      .send({ status: 'TODO' })
    expect(res.status).toBe(403)
  })

  it('un membre dépose un livrable, un extérieur ne peut pas le supprimer', async () => {
    const created = await request(app)
      .post('/api/v1/deliverables')
      .set('Authorization', student.token)
      .field('projectId', String(projectId))
      .field('type', 'AUTRE')
      .attach('file', Buffer.from('test'), 'test.pdf')
    expect(created.status).toBe(201)

    await request(app)
      .delete(`/api/v1/deliverables/${created.body.id}`)
      .set('Authorization', outsider.token)
      .expect(403)

    await request(app)
      .delete(`/api/v1/deliverables/${created.body.id}`)
      .set('Authorization', student.token)
      .expect(204)
  })
})
