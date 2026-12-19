import { query } from '../config/db.js'

export function mapNotification(row) {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    message: row.message,
    read: Boolean(row.read_at),
    createdAt: row.created_at,
  }
}

export async function createNotification({ userId, type, title, message }) {
  if (!userId) return null
  const result = await query(
    'INSERT INTO notifications (user_id, type, title, message) VALUES (?, ?, ?, ?)',
    [userId, type, title, message]
  )
  return result.insertId
}

export async function notifyTaskAssigned(userId, taskTitle, projectTitle) {
  return createNotification({
    userId,
    type: 'TASK_ASSIGNED',
    title: 'Nouvelle tâche assignée',
    message: `La tâche « ${taskTitle} » vous a été assignée dans le projet « ${projectTitle} ».`,
  })
}

export async function notifyDeliverableReviewed(userId, deliverableTitle, status) {
  const label = status === 'APPROVED' ? 'validé' : 'refusé'
  return createNotification({
    userId,
    type: 'DELIVERABLE_REVIEWED',
    title: `Livrable ${label}`,
    message: `Votre livrable « ${deliverableTitle} » a été ${label}.`,
  })
}

export async function notifyProjectMemberAdded(userId, projectTitle) {
  return createNotification({
    userId,
    type: 'PROJECT_MEMBER_ADDED',
    title: 'Ajout à un projet',
    message: `Vous avez été ajouté au projet « ${projectTitle} ».`,
  })
}
