import nodemailer from 'nodemailer'
import { env } from '../config/env.js'
import { AppError } from '../utils/errors.js'
import { logger } from '../utils/logger.js'

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function createTransporter() {
  const { host, port, secure, user, pass } = env.smtp
  if (!host || !user || !pass) {
    throw new AppError(
      503,
      'Le service d’envoi d’e-mails SMTP n’est pas configuré côté serveur.'
    )
  }

  return nodemailer.createTransport({
    host,
    port,
    secure,
    requireTLS: !secure,
    tls: {
      minVersion: 'TLSv1.2',
      rejectUnauthorized: true,
    },
    auth: { user, pass },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  })
}

export async function verifySmtpConnection() {
  const transporter = createTransporter()
  await transporter.verify()
  return true
}

function renderEmailLayout({ preheader, title, subtitle, bodyHtml, footerNote }) {
  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f3ff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1e1b4b;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f3ff;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background-color:#ffffff;border-radius:16px;border:1px solid #e5e7eb;overflow:hidden;box-shadow:0 10px 30px rgba(79,70,229,0.08);">
          <tr>
            <td style="background:linear-gradient(135deg,#4f46e5,#7c3aed);padding:28px 32px;text-align:center;">
              <div style="display:inline-block;padding:6px 14px;border-radius:999px;background-color:rgba(255,255,255,0.16);color:#ffffff;font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;margin-bottom:10px;">
                PFE Platform
              </div>
              <h1 style="margin:0;color:#ffffff;font-size:22px;line-height:1.3;font-weight:800;">
                ${escapeHtml(title)}
              </h1>
              ${
                subtitle
                  ? `<p style="margin:8px 0 0;color:#e0e7ff;font-size:14px;line-height:1.5;">${escapeHtml(subtitle)}</p>`
                  : ''
              }
            </td>
          </tr>
          <tr>
            <td style="padding:32px;">
              ${bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:20px 32px;background-color:#fafaff;border-top:1px solid #eef2ff;text-align:center;">
              <p style="margin:0 0 6px;color:#64748b;font-size:12px;line-height:1.5;">
                ${escapeHtml(footerNote || 'Cet e-mail a été envoyé automatiquement par PFE Platform.')}
              </p>
              <p style="margin:0;color:#94a3b8;font-size:11px;">
                © ${new Date().getFullYear()} PFE Platform — Gestion des Projets de Fin d’Études
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`
}

async function dispatchMail({ to, subject, text, html, context }) {
  const transporter = createTransporter()
  try {
    await transporter.sendMail({
      from: env.smtp.from,
      to,
      subject,
      text,
      html,
    })
    logger.info(`Email envoyé (${context})`)
  } catch (err) {
    logger.error(`Échec envoi email (${context}) : ${err?.code || err?.message}`)
    throw new AppError(
      502,
      'Impossible d’envoyer l’e-mail pour le moment. Veuillez réessayer dans quelques instants.'
    )
  }
}

export async function sendVerificationOtpEmail({ to, firstName, otp }) {
  const minutes = env.email.verificationExpiresMinutes
  const safeName = escapeHtml(firstName || 'Étudiant')
  const safeOtp = escapeHtml(otp)

  const html = renderEmailLayout({
    preheader: `Votre code de vérification PFE Platform : ${otp}`,
    title: 'Bienvenue sur PFE Platform',
    subtitle: 'Vérifiez votre adresse e-mail pour activer votre compte étudiant',
    bodyHtml: `
      <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#334155;">
        Bonjour <strong>${safeName}</strong>,
      </p>
      <p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:#334155;">
        Votre code de vérification est :
      </p>
      <div style="margin:24px 0;padding:20px;background-color:#f5f3ff;border:1px dashed #8b5cf6;border-radius:12px;text-align:center;">
        <div style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.1em;color:#6d28d9;margin-bottom:8px;">
          Votre code de vérification
        </div>
        <div style="font-family:'Courier New',Courier,monospace;font-size:34px;font-weight:800;letter-spacing:10px;color:#4c1d95;">
          ${safeOtp}
        </div>
      </div>
      <p style="margin:0 0 10px;font-size:14px;line-height:1.6;color:#475569;">
        <strong>Ce code expire dans ${minutes} minutes.</strong>
      </p>
      <p style="margin:0;font-size:13px;line-height:1.6;color:#dc2626;font-weight:600;">
        Ne partagez jamais ce code avec une autre personne.
      </p>
    `,
    footerNote: 'Si vous n’êtes pas à l’origine de cette inscription, vous pouvez ignorer cet e-mail.',
  })

  const text = [
    'Bienvenue sur PFE Platform',
    '',
    `Bonjour ${firstName || 'Étudiant'},`,
    '',
    `Votre code de vérification : ${otp}`,
    '',
    `Ce code expire dans ${minutes} minutes.`,
    'Ne partagez jamais ce code avec une autre personne.',
    '',
    'Si vous n’êtes pas à l’origine de cette inscription, ignorez cet e-mail.',
  ].join('\n')

  await dispatchMail({
    to,
    subject: 'Votre code de vérification — PFE Platform',
    text,
    html,
    context: 'verification-otp',
  })
}

export async function sendPasswordReset(to, token) {
  const minutes = env.email.passwordResetExpiresMinutes
  // Le jeton est placé dans le fragment (#) pour éviter toute fuite dans les logs serveur ou Referer
  const link = `${env.frontendUrl}/reset-password#${token}`
  const safeLink = escapeHtml(link)

  const html = renderEmailLayout({
    preheader: 'Réinitialisez votre mot de passe PFE Platform',
    title: 'Réinitialisation du mot de passe',
    subtitle: 'Une demande de réinitialisation a été effectuée pour votre compte',
    bodyHtml: `
      <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#334155;">
        Bonjour,
      </p>
      <p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#334155;">
        Cliquez sur le bouton ci-dessous pour choisir un nouveau mot de passe :
      </p>
      <div style="text-align:center;margin:28px 0;">
        <a href="${safeLink}" style="display:inline-block;padding:14px 28px;background:linear-gradient(135deg,#4f46e5,#7c3aed);color:#ffffff;text-decoration:none;font-size:15px;font-weight:700;border-radius:12px;">
          Réinitialiser mon mot de passe
        </a>
      </div>
      <p style="margin:0 0 12px;font-size:14px;line-height:1.6;color:#475569;">
        Ce lien est à usage unique et expire dans <strong>${minutes} minutes</strong>.
      </p>
      <p style="margin:0;font-size:13px;line-height:1.6;color:#64748b;">
        Si vous n’avez pas demandé cette réinitialisation, aucune action n’est requise.
      </p>
    `,
    footerNote: 'Ne transférez jamais ce lien de réinitialisation.',
  })

  const text = [
    'Réinitialisation de votre mot de passe — PFE Platform',
    '',
    `Pour choisir un nouveau mot de passe, ouvrez ce lien (valable ${minutes} minutes) :`,
    link,
    '',
    'Si vous n’avez rien demandé, ignorez cet e-mail.',
  ].join('\n')

  await dispatchMail({
    to,
    subject: 'Réinitialisation de votre mot de passe — PFE Platform',
    text,
    html,
    context: 'password-reset',
  })
}

export async function sendPasswordChangedConfirmation({ to, firstName }) {
  const safeName = escapeHtml(firstName || 'Utilisateur')
  const loginLink = escapeHtml(`${env.frontendUrl}/login`)

  const html = renderEmailLayout({
    preheader: 'Votre mot de passe PFE Platform a été modifié',
    title: 'Mot de passe modifié',
    subtitle: 'Confirmation de sécurité de votre compte',
    bodyHtml: `
      <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#334155;">
        Bonjour <strong>${safeName}</strong>,
      </p>
      <p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:#334155;">
        Votre mot de passe sur <strong>PFE Platform</strong> a bien été réinitialisé. Par mesure de sécurité, toutes vos sessions précédentes ont été déconnectées.
      </p>
      <div style="text-align:center;margin:24px 0;">
        <a href="${loginLink}" style="display:inline-block;padding:12px 24px;background-color:#4f46e5;color:#ffffff;text-decoration:none;font-size:14px;font-weight:700;border-radius:10px;">
          Se connecter
        </a>
      </div>
      <p style="margin:0;font-size:13px;line-height:1.6;color:#dc2626;font-weight:600;">
        Si vous n’êtes pas à l’origine de ce changement, contactez immédiatement l’administrateur de la plateforme.
      </p>
    `,
  })

  const text = [
    'Confirmation de changement de mot de passe — PFE Platform',
    '',
    `Bonjour ${firstName || 'Utilisateur'},`,
    '',
    'Votre mot de passe a bien été modifié. Toutes vos sessions précédentes ont été déconnectées.',
    `Connexion : ${env.frontendUrl}/login`,
    '',
    'Si vous n’êtes pas à l’origine de ce changement, contactez immédiatement l’administrateur.',
  ].join('\n')

  await dispatchMail({
    to,
    subject: 'Votre mot de passe a été modifié — PFE Platform',
    text,
    html,
    context: 'password-changed',
  })
}
