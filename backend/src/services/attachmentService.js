import { env } from '../config/env.js'
import { AppError, BadRequestError } from '../utils/errors.js'
import { logger } from '../utils/logger.js'

const GROQ = 'https://api.groq.com/openai/v1'
export const MAX_TEXT = 12000

async function callGroq(path, options) {
  if (!env.ai.apiKey || env.ai.provider !== 'groq') {
    throw new AppError(503, 'Images et messages vocaux indisponibles : clé Groq non configurée.')
  }
  const res = await fetch(`${GROQ}${path}`, {
    ...options,
    headers: { Authorization: `Bearer ${env.ai.apiKey}`, ...options.headers },
    signal: AbortSignal.timeout(50000),
  })
  if (!res.ok) {
    logger.warn(`Groq ${path} : ${res.status} ${(await res.text()).slice(0, 300)}`)
    throw new AppError(502, 'Le service IA n’a pas pu traiter le fichier. Réessayez.')
  }
  return res.json()
}

async function readPdf(buffer) {
  // Le worker est chargé explicitement pour être inclus dans le déploiement
  globalThis.pdfjsWorker = await import('pdfjs-dist/legacy/build/pdf.worker.mjs')
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  let text = ''
  try {
    const doc = await getDocument({ data: new Uint8Array(buffer), isEvalSupported: false, verbosity: 0 }).promise
    for (let n = 1; n <= doc.numPages && text.length < MAX_TEXT; n++) {
      const content = await (await doc.getPage(n)).getTextContent()
      text += content.items.map((item) => item.str + (item.hasEOL ? '\n' : '')).join('') + '\n'
    }
    await doc.destroy()
  } catch (err) {
    logger.warn(`PDF illisible : ${err.message}`)
    throw new BadRequestError('PDF illisible ou protégé par mot de passe.')
  }
  if (!text.trim()) {
    throw new BadRequestError('Ce PDF ne contient pas de texte (scan). Envoyez plutôt une capture de la page.')
  }
  return text.trim()
}

async function readImage(buffer, mimetype) {
  const data = await callGroq('/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: process.env.AI_VISION_MODEL || 'qwen/qwen3.8-27b',
      max_tokens: 3000,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: 'Décris cette image en français et transcris tout le texte visible.' },
            { type: 'image_url', image_url: { url: `data:${mimetype};base64,${buffer.toString('base64')}` } },
          ],
        },
      ],
    }),
  })
  const text = (data.choices?.[0]?.message?.content || '').replace(/<think>[\s\S]*?(<\/think>|$)/g, '').trim()
  if (!text) throw new AppError(502, 'L’image n’a pas pu être lue. Réessayez.')
  return text
}

// Le type est vérifié sur le contenu du fichier, pas sur son nom
function detectType(buffer) {
  if (buffer.subarray(0, 4).toString() === '%PDF') return 'application/pdf'
  if (buffer.subarray(1, 4).toString() === 'PNG') return 'image/png'
  if (buffer[0] === 0xff && buffer[1] === 0xd8) return 'image/jpeg'
  if (buffer.subarray(8, 12).toString() === 'WEBP') return 'image/webp'
  return null
}

export async function extractAttachment(file) {
  const type = detectType(file.buffer)
  if (!type) throw new BadRequestError('Format accepté : PDF, PNG, JPEG ou WEBP.')
  const text = type === 'application/pdf' ? await readPdf(file.buffer) : await readImage(file.buffer, type)
  return text.slice(0, MAX_TEXT)
}

export async function transcribeAudio(file) {
  const form = new FormData()
  const extension = file.mimetype.includes('mp4') ? 'mp4' : file.mimetype.includes('ogg') ? 'ogg' : 'webm'
  form.append('file', new Blob([file.buffer], { type: file.mimetype }), `vocal.${extension}`)
  form.append('model', process.env.AI_TRANSCRIBE_MODEL || 'whisper-large-v3-turbo')
  const data = await callGroq('/audio/transcriptions', { method: 'POST', body: form })
  return (data.text || '').trim()
}
