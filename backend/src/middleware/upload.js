import multer from 'multer'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { env } from '../config/env.js'
import { BadRequestError } from '../utils/errors.js'

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.docx', '.pptx', '.zip', '.md', '.txt'])
const MAX_FILE_SIZE = 20 * 1024 * 1024 // 20 MB

fs.mkdirSync(env.uploadDir, { recursive: true })

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdirSync(env.uploadDir, { recursive: true })
    cb(null, env.uploadDir)
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase()
    const uniqueName = `${Date.now()}-${crypto.randomUUID()}${ext}`
    cb(null, uniqueName)
  },
})

export const uploadDeliverable = multer({
  storage,
  limits: { fileSize: MAX_FILE_SIZE },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase()
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      return cb(
        new BadRequestError(
          `Extension de fichier non autorisée (${ext || 'aucune'}). Extensions acceptées : pdf, docx, pptx, zip, md, txt.`
        )
      )
    }
    return cb(null, true)
  },
})
