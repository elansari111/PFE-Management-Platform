import { query } from '../config/db.js'
import { ForbiddenError } from '../utils/errors.js'

// Seuls les étudiants sont limités à leurs projets ; admin et encadrants voient tout.
export const isStudent = (user) => user.role === 'STUDENT'

export const MEMBER_PROJECTS = 'SELECT project_id FROM project_members WHERE user_id = ?'

export async function assertProjectAccess(user, projectId) {
  if (!isStudent(user)) return
  const rows = await query('SELECT id FROM project_members WHERE project_id = ? AND user_id = ?', [
    projectId,
    user.id,
  ])
  if (rows.length === 0) throw new ForbiddenError('Vous n’êtes pas membre de ce projet')
}
