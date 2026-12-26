import { Router } from 'express'
import { query } from '../config/db.js'
import { authenticateJWT, authorizeRoles } from '../middleware/auth.js'
import { validateBody } from '../middleware/validate.js'
import { requestDecisionSchema } from '../schemas/index.js'
import { createNotification } from '../services/notificationService.js'
import { ConflictError, NotFoundError } from '../utils/errors.js'

const router = Router()

// Admin et encadrants : demandes en attente. Étudiant : ses propres demandes.
router.get('/', authenticateJWT, async (req, res, next) => {
  try {
    const own = req.user.role === 'STUDENT'
    const rows = await query(
      `SELECT r.id, r.kind, r.status, r.project_id, p.title, u.first_name, u.last_name
       FROM project_requests r
       JOIN projects p ON p.id = r.project_id
       JOIN users u ON u.id = r.user_id
       WHERE ${own ? 'r.user_id = ?' : "r.status = 'PENDING'"}
       ORDER BY r.id DESC`,
      own ? [req.user.id] : []
    )
    return res.status(200).json(
      rows.map((r) => ({
        id: r.id,
        kind: r.kind,
        status: r.status,
        projectId: r.project_id,
        projectTitle: r.title,
        studentName: `${r.first_name} ${r.last_name}`,
      }))
    )
  } catch (err) {
    return next(err)
  }
})

router.patch(
  '/:id',
  authenticateJWT,
  authorizeRoles('ADMIN', 'SUPERVISOR'),
  validateBody(requestDecisionSchema),
  async (req, res, next) => {
    try {
      const { decision } = req.body
      const [request] = await query(
        `SELECT r.*, p.title FROM project_requests r JOIN projects p ON p.id = r.project_id
         WHERE r.id = ? AND r.status = 'PENDING'`,
        [Number(req.params.id)]
      )
      if (!request) throw new NotFoundError('Demande introuvable ou déjà traitée')
      const accepted = decision === 'ACCEPTED'
      if (accepted) {
        const member = await query('SELECT id FROM project_members WHERE user_id = ?', [request.user_id])
        if (member.length > 0) throw new ConflictError('Cet étudiant a déjà un projet')
      }

      const claim = await query(
        "UPDATE project_requests SET status = ?, decided_at = NOW() WHERE id = ? AND status = 'PENDING'",
        [decision, request.id]
      )
      if (!claim.affectedRows) throw new ConflictError('Demande déjà traitée')

      if (accepted) {
        await query('INSERT INTO project_members (project_id, user_id) VALUES (?, ?)', [
          request.project_id,
          request.user_id,
        ])
        // L'encadrant ou l'admin qui accepte rejoint aussi le projet proposé
        if (request.kind === 'PROPOSAL') {
          await query('INSERT INTO project_members (project_id, user_id) VALUES (?, ?)', [
            request.project_id,
            req.user.id,
          ])
        }
      }
      if (request.kind === 'PROPOSAL') {
        await query('UPDATE projects SET status = ? WHERE id = ?', [
          accepted ? 'APPROVED' : 'ARCHIVED',
          request.project_id,
        ])
      }
      await createNotification({
        userId: request.user_id,
        type: 'PROJECT_REQUEST_DECIDED',
        title: accepted ? 'Demande acceptée' : 'Demande refusée',
        message: `Votre demande pour « ${request.title} » a été ${accepted ? 'acceptée' : 'refusée'}.`,
      })
      return res.status(204).send()
    } catch (err) {
      return next(err)
    }
  }
)

export default router
