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

export async function notifyProjectStatusChanged(projectId, projectTitle, status, actorId) {
  const labels = {
    PROPOSED: 'Proposé',
    PENDING: 'En attente',
    APPROVED: 'Validé',
    IN_PROGRESS: 'En cours',
    COMPLETED: 'Terminé',
    ARCHIVED: 'Archivé',
  }
  const members = await query('SELECT user_id FROM project_members WHERE project_id = ?', [projectId])
  for (const member of members) {
    if (member.user_id === actorId) continue
    await createNotification({
      userId: member.user_id,
      type: 'PROJECT_STATUS_CHANGED',
      title: 'Statut du projet modifié',
      message: `Le projet « ${projectTitle} » est passé au statut « ${labels[status] || status} ».`,
    })
  }
}

// Crée les alertes manquantes pour les tâches à rendre dans les 3 jours (une seule par tâche et par date)
export async function notifyUpcomingDeadlines(userId) {
  const tasks = await query(
    `SELECT title, DATE_FORMAT(due_date, '%d/%m/%Y') AS due
     FROM tasks
     WHERE assigned_to = ? AND status <> 'DONE'
       AND due_date BETWEEN CURDATE() AND CURDATE() + INTERVAL 3 DAY`,
    [userId]
  )
  for (const task of tasks) {
    const message = `La tâche « ${task.title} » est à rendre le ${task.due}.`
    const existing = await query(
      "SELECT id FROM notifications WHERE user_id = ? AND type = 'DEADLINE_SOON' AND message = ?",
      [userId, message]
    )
    if (existing.length === 0) {
      await createNotification({ userId, type: 'DEADLINE_SOON', title: 'Deadline proche', message })
    }
  }
}
