import { Router } from 'express'
import { query } from '../config/db.js'
import { authenticateJWT } from '../middleware/auth.js'
import { mapNotification, notifyUpcomingDeadlines } from '../services/notificationService.js'
import { NotFoundError } from '../utils/errors.js'
import { logger } from '../utils/logger.js'

const router = Router()

router.get('/', authenticateJWT, async (req, res, next) => {
  try {
    const unreadOnly = String(req.query.unreadOnly) === 'true'
    const sql = unreadOnly
      ? 'SELECT * FROM notifications WHERE user_id = ? AND read_at IS NULL ORDER BY created_at DESC'
      : 'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC'

    const rows = await query(sql, [req.user.id])
    return res.status(200).json(rows.map(mapNotification))
  } catch (err) {
    return next(err)
  }
})

router.get('/unread-count', authenticateJWT, async (req, res, next) => {
  try {
    await notifyUpcomingDeadlines(req.user.id).catch((err) =>
      logger.error(`Alertes de deadline impossibles : ${err.message}`)
    )
    const rows = await query(
      'SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND read_at IS NULL',
      [req.user.id]
    )
    return res.status(200).json({ count: Number(rows[0].count || 0) })
  } catch (err) {
    return next(err)
  }
})

router.patch('/:id/read', authenticateJWT, async (req, res, next) => {
  try {
    const id = Number(req.params.id)
    const result = await query(
      'UPDATE notifications SET read_at = COALESCE(read_at, NOW()) WHERE id = ? AND user_id = ?',
      [id, req.user.id]
    )
    if (result.affectedRows === 0) {
      throw new NotFoundError('Notification introuvable')
    }
    return res.status(204).send()
  } catch (err) {
    return next(err)
  }
})

router.patch('/read-all', authenticateJWT, async (req, res, next) => {
  try {
    await query('UPDATE notifications SET read_at = NOW() WHERE user_id = ? AND read_at IS NULL', [
      req.user.id,
    ])
    return res.status(204).send()
  } catch (err) {
    return next(err)
  }
})

router.delete('/:id', authenticateJWT, async (req, res, next) => {
  try {
    const id = Number(req.params.id)
    const result = await query('DELETE FROM notifications WHERE id = ? AND user_id = ?', [
      id,
      req.user.id,
    ])
    if (result.affectedRows === 0) {
      throw new NotFoundError('Notification introuvable')
    }
    return res.status(204).send()
  } catch (err) {
    return next(err)
  }
})

export default router
