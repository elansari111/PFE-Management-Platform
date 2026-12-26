import nodemailer from 'nodemailer'
import { logger } from '../utils/logger.js'

const appUrl = () => (process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, '')

export async function sendPasswordReset(to, token) {
  const { SMTP_USER, SMTP_PASS } = process.env
  const host = process.env.SMTP_HOST || 'smtp.gmail.com'
  if (host === 'smtp.gmail.com' && (!SMTP_USER || !SMTP_PASS)) {
    logger.error('Email non envoyé : SMTP_USER ou SMTP_PASS manquant')
    return
  }
  const transport = nodemailer.createTransport({
    host,
    port: Number(process.env.SMTP_PORT || 587),
    auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASS } : undefined,
  })
  // Le jeton est après le # : il n'apparaît pas dans les journaux du serveur web
  const link = `${appUrl()}/reset-password#${token}`
  await transport.sendMail({
    from: SMTP_USER || 'no-reply@pfe.local',
    to,
    subject: 'Réinitialisation de votre mot de passe PFE',
    text: `Pour choisir un nouveau mot de passe, ouvrez ce lien (valable 30 minutes) :\n\n${link}\n\nSi vous n'avez rien demandé, ignorez cet email.`,
  })
}
