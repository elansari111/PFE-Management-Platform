import { Router } from 'express'
import fs from 'node:fs'
import path from 'node:path'
import { query } from '../config/db.js'
import { env } from '../config/env.js'
import { authenticateJWT, authorizeRoles } from '../middleware/auth.js'
import { uploadDeliverable } from '../middleware/upload.js'
import { validateBody } from '../middleware/validate.js'
import { deliverableReviewSchema, DeliverableTypeEnum } from '../schemas/index.js'
import { assertProjectAccess, isStudent, MEMBER_PROJECTS } from '../services/accessService.js'
import { notifyDeliverableReviewed } from '../services/notificationService.js'
import { BadRequestError, ForbiddenError, NotFoundError } from '../utils/errors.js'
import { buildPageResponse, parsePagination } from '../utils/pagination.js'

const router = Router()

function mapDeliverableResponse(row) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    type: row.type,
    version: row.version,
    status: row.status,
    originalFilename: row.original_filename,
    contentType: row.content_type,
    fileSize: row.file_size,
    comment: row.comment,
    submissionDate: row.submission_date,
    projectId: row.project_id,
    projectTitle: row.project_title,
    createdBy: row.created_by
      ? {
          id: row.created_by,
          fullName: `${row.creator_first_name} ${row.creator_last_name}`.trim(),
        }
      : null,
    reviewedBy: row.reviewed_by
      ? {
          id: row.reviewed_by,
          fullName: `${row.reviewer_first_name} ${row.reviewer_last_name}`.trim(),
        }
      : null,
    reviewedAt: row.reviewed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

const DELIVERABLE_SELECT = `
  SELECT d.*, p.title AS project_title,
         uc.first_name AS creator_first_name, uc.last_name AS creator_last_name,
         ur.first_name AS reviewer_first_name, ur.last_name AS reviewer_last_name
  FROM deliverables d
  JOIN projects p ON p.id = d.project_id
  LEFT JOIN users uc ON uc.id = d.created_by
  LEFT JOIN users ur ON ur.id = d.reviewed_by
`

router.post(
  '/',
  authenticateJWT,
  authorizeRoles('STUDENT', 'ADMIN'),
  uploadDeliverable.single('file'),
  async (req, res, next) => {
    try {
      if (!req.file) {
        throw new BadRequestError('Le fichier du livrable est obligatoire')
      }

      const projectId = Number(req.body.projectId)
      if (!projectId || Number.isNaN(projectId)) {
        throw new BadRequestError('projectId invalide')
      }

      const typeResult = DeliverableTypeEnum.safeParse(req.body.type)
      if (!typeResult.success) {
        throw new BadRequestError('Type de livrable invalide')
      }

      const title = String(req.body.title || req.file.originalname).trim()
      if (title.length < 2) {
        throw new BadRequestError('Le titre doit contenir au moins 2 caractères')
      }

      const projects = await query('SELECT id FROM projects WHERE id = ?', [projectId])
      if (projects.length === 0) throw new NotFoundError('Projet introuvable')
      await assertProjectAccess(req.user, projectId)

      const maxVerRows = await query(
        'SELECT COALESCE(MAX(version), 0) AS maxVer FROM deliverables WHERE project_id = ? AND type = ?',
        [projectId, typeResult.data]
      )
      const nextVersion = Number(maxVerRows[0].maxVer || 0) + 1

      const storedFilename = req.file.filename
      const filePath = path.join(env.uploadDir, storedFilename)

      const result = await query(
        `INSERT INTO deliverables
         (title, description, type, version, status, original_filename, stored_filename, content_type, file_size, file_path, project_id, created_by)
         VALUES (?, ?, ?, ?, 'SUBMITTED', ?, ?, ?, ?, ?, ?, ?)`,
        [
          title,
          req.body.description ?? null,
          typeResult.data,
          nextVersion,
          req.file.originalname,
          storedFilename,
          req.file.mimetype || 'application/octet-stream',
          req.file.size,
          filePath,
          projectId,
          req.user.id,
        ]
      )

      const [created] = await query(`${DELIVERABLE_SELECT} WHERE d.id = ?`, [result.insertId])
      return res.status(201).json(mapDeliverableResponse(created))
    } catch (err) {
      // Dépôt refusé : ne pas laisser le fichier sur le disque
      if (req.file) fs.promises.unlink(path.join(env.uploadDir, req.file.filename)).catch(() => {})
      return next(err)
    }
  }
)

router.get('/', authenticateJWT, async (req, res, next) => {
  try {
    const { page, size, offset, sortBy, direction } = parsePagination(req.query, 'deliverables')
    const conditions = []
    const params = []

    if (req.query.projectId) {
      conditions.push('d.project_id = ?')
      params.push(Number(req.query.projectId))
    }
    if (req.query.status) {
      conditions.push('d.status = ?')
      params.push(req.query.status)
    }

    if (isStudent(req.user)) {
      conditions.push(`d.project_id IN (${MEMBER_PROJECTS})`)
      params.push(req.user.id)
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''
    const countRows = await query(
      `SELECT COUNT(*) AS total FROM deliverables d ${whereClause}`,
      params
    )
    const total = countRows[0].total

    const rows = await query(
      `${DELIVERABLE_SELECT} ${whereClause} ORDER BY ${sortBy} ${direction} LIMIT ? OFFSET ?`,
      [...params, size, offset]
    )

    return res.status(200).json(buildPageResponse(rows.map(mapDeliverableResponse), page, size, total))
  } catch (err) {
    return next(err)
  }
})

router.get('/:id/download', authenticateJWT, async (req, res, next) => {
  try {
    const id = Number(req.params.id)
    const rows = await query('SELECT * FROM deliverables WHERE id = ?', [id])
    if (rows.length === 0) throw new NotFoundError('Livrable introuvable')

    const deliv = rows[0]
    await assertProjectAccess(req.user, deliv.project_id)
    const resolvedPath = deliv.stored_filename
      ? path.join(env.uploadDir, deliv.stored_filename)
      : deliv.file_path

    if (!resolvedPath || !fs.existsSync(resolvedPath)) {
      throw new NotFoundError('Fichier physique introuvable sur le serveur')
    }

    const filename = deliv.original_filename || path.basename(resolvedPath)
    res.setHeader('Content-Type', deliv.content_type || 'application/octet-stream')
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(filename)}"`)
    return fs.createReadStream(resolvedPath).pipe(res)
  } catch (err) {
    return next(err)
  }
})

router.patch(
  '/:id/review',
  authenticateJWT,
  authorizeRoles('ADMIN', 'SUPERVISOR'),
  validateBody(deliverableReviewSchema),
  async (req, res, next) => {
    try {
      const id = Number(req.params.id)
      const { status, comment } = req.body

      const existing = await query('SELECT * FROM deliverables WHERE id = ?', [id])
      if (existing.length === 0) throw new NotFoundError('Livrable introuvable')
      const deliv = existing[0]

      await query(
        'UPDATE deliverables SET status = ?, comment = ?, reviewed_by = ?, reviewed_at = NOW() WHERE id = ?',
        [status, comment ?? null, req.user.id, id]
      )

      if (deliv.created_by) {
        await notifyDeliverableReviewed(deliv.created_by, deliv.title, status)
      }

      const [updated] = await query(`${DELIVERABLE_SELECT} WHERE d.id = ?`, [id])
      return res.status(200).json(mapDeliverableResponse(updated))
    } catch (err) {
      return next(err)
    }
  }
)

router.delete('/:id', authenticateJWT, async (req, res, next) => {
  try {
    const id = Number(req.params.id)
    const rows = await query('SELECT * FROM deliverables WHERE id = ?', [id])
    if (rows.length === 0) throw new NotFoundError('Livrable introuvable')

    const deliv = rows[0]
    const ownPending = deliv.created_by === req.user.id && deliv.status === 'SUBMITTED'
    if (req.user.role !== 'ADMIN' && !ownPending) {
      throw new ForbiddenError('Vous ne pouvez pas supprimer ce livrable')
    }
    await query('DELETE FROM deliverables WHERE id = ?', [id])

    if (deliv.stored_filename) {
      const filePath = path.join(env.uploadDir, deliv.stored_filename)
      fs.promises.unlink(filePath).catch(() => {})
    }

    return res.status(204).send()
  } catch (err) {
    return next(err)
  }
})

export default router
