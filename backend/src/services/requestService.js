import { query } from '../config/db.js'
import { ConflictError } from '../utils/errors.js'
import { createNotification } from './notificationService.js'

export async function assertStudentIsFree(userId) {
  const member = await query('SELECT project_id FROM project_members WHERE user_id = ?', [userId])
  if (member.length > 0) {
    throw new ConflictError('Vous avez déjà choisi un projet PFE. Un seul projet est autorisé par étudiant.')
  }
  const pending = await query("SELECT id FROM project_requests WHERE user_id = ? AND status = 'PENDING'", [userId])
  if (pending.length > 0) throw new ConflictError('Vous avez déjà une demande en attente')
}

export async function createRequest(projectId, userId, kind, projectTitle) {
  const result = await query('INSERT INTO project_requests (project_id, user_id, kind) VALUES (?, ?, ?)', [
    projectId,
    userId,
    kind,
  ])
  const managers = await query("SELECT id FROM users WHERE role IN ('ADMIN', 'SUPERVISOR') AND active = 1")
  const what = kind === 'PROPOSAL' ? 'proposition de projet' : 'demande d’adhésion'
  for (const manager of managers) {
    await createNotification({
      userId: manager.id,
      type: 'PROJECT_REQUEST',
      title: 'Demande à traiter',
      message: `Nouvelle ${what} : « ${projectTitle} ».`,
    })
  }
  return { id: result.insertId, projectId, userId, kind, status: 'PENDING' }
}
