# Vérification Email (OTP) & Réinitialisation du Mot de Passe — PFE Platform

Ce document détaille l'architecture, la configuration SMTP Gmail, les migrations MySQL / TiDB Cloud et la procédure de test pour :
1. **L'inscription étudiante avec vérification d'adresse e-mail par code OTP à 6 chiffres**.
2. **La réinitialisation sécurisée du mot de passe par lien e-mail**.

---

## 1. Architecture & Parcours

### A. Inscription avec vérification e-mail (OTP)
1. `POST /api/v1/auth/register` valide les champs, vérifie qu'aucun compte n'existe dans `users`, hache le mot de passe avec `bcrypt`, génère un code OTP à 6 chiffres via `crypto.randomInt(100000, 1000000)`, stocke son empreinte HMAC-SHA256 (`EMAIL_OTP_SECRET`) dans `email_verifications` et envoie l'e-mail via Nodemailer. **Aucun JWT n'est délivré.**
2. Le frontend affiche automatiquement le composant `EmailVerificationStep` (6 cases OTP, collage, minuterie `10:00`, bouton `Renvoyer le code` avec délai `60s`, modification d'e-mail).
3. `POST /api/v1/auth/verify-email` vérifie la limite de tentatives (max 5), l'expiration (10 min), compare les empreintes avec `crypto.timingSafeEqual`, consomme atomiquement le challenge (`consumed_at = NOW()`), crée le compte `STUDENT` vérifié dans `users` et retourne le JWT applicatif.
4. `POST /api/v1/auth/resend-verification` respecte le cooldown de 60 secondes, invalide l'ancien code en remplaçant `otp_hash` et remet le compteur de tentatives à `0`.

### B. Mot de passe oublié & réinitialisation
1. `POST /api/v1/auth/forgot-password` applique un rate limiting persistant, ignore silencieusement les comptes désactivés, non vérifiés ou exclusivement Google (`password IS NULL`), invalide les anciens liens, génère un jeton aléatoire de 32 octets (`crypto.randomBytes(32)`), enregistre son hash SHA-256 dans `password_reset_tokens` (expiration `15` min) et envoie le lien `${FRONTEND_URL}/reset-password#<token>` (le fragment `#` empêche toute fuite dans les logs serveur ou `Referer`).
2. `POST /api/v1/auth/reset-password` consomme atomiquement le jeton, met à jour le mot de passe, incrémente `users.token_version` (invalidant toutes les sessions JWT précédentes) et envoie un e-mail de confirmation.

### C. Compatibilité Google Authentication
- Les comptes créés ou connectés via Google (`verifyIdToken`) sont marqués `email_verified = TRUE` sans étape OTP supplémentaire.
- Les utilisateurs historiques existants restent vérifiés par défaut (`email_verified DEFAULT TRUE`).

---

## 2. Variables d'environnement (`backend/.env`)

```env
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=votre-adresse@gmail.com
SMTP_PASS=votre-mot-de-passe-application
MAIL_FROM="PFE Platform <votre-adresse@gmail.com>"
FRONTEND_URL=http://localhost:5173
EMAIL_VERIFICATION_EXPIRES_MINUTES=10
EMAIL_RESEND_COOLDOWN_SECONDS=60
PASSWORD_RESET_EXPIRES_MINUTES=15
EMAIL_OTP_SECRET=secret-hmac-aleatoire-32-caracteres-minimum
```

---

## 3. Configuration Gmail SMTP (Port 587 STARTTLS)

1. Activer la validation en deux étapes sur le compte Google expéditeur.
2. Créer un **Mot de passe d'application** dans *Compte Google → Sécurité → Mots de passe des applications*.
3. Renseigner `SMTP_USER` et `SMTP_PASS` (sans espaces).
4. `mailService.js` utilise `secure: false`, `requireTLS: true`, `tls: { minVersion: 'TLSv1.2', rejectUnauthorized: true }` avec timeouts réseau.

---

## 4. Docker Compose

`docker-compose.yml` transmet `FRONTEND_URL`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`, `EMAIL_OTP_SECRET`, `EMAIL_VERIFICATION_EXPIRES_MINUTES`, `EMAIL_RESEND_COOLDOWN_SECONDS` et `PASSWORD_RESET_EXPIRES_MINUTES` au conteneur `backend`.

---

## 5. Migration MySQL / TiDB Cloud (`V14`)

Fichier : [backend/db/migrations/V14__add_email_verification_and_token_version.sql](backend/db/migrations/V14__add_email_verification_and_token_version.sql)

### Vérification AVANT migration (TiDB Cloud / MySQL)
```sql
SELECT version, applied_at FROM schema_migrations ORDER BY applied_at DESC;
SHOW COLUMNS FROM users LIKE 'email_verified';
SHOW COLUMNS FROM users LIKE 'token_version';
SHOW TABLES LIKE 'email_verifications';
SHOW TABLES LIKE 'auth_rate_limits';
```

### Application via `npm run migrate` (recommandé avant déploiement)
```powershell
cd backend
npm run migrate
```
*(Ou exécuter le contenu de `V14__add_email_verification_and_token_version.sql` dans la console SQL TiDB Cloud puis enregistrer `INSERT IGNORE INTO schema_migrations (version) VALUES ('V14__add_email_verification_and_token_version.sql');` uniquement après vérification des colonnes/tables.)*

### Vérification APRÈS migration
```sql
SHOW COLUMNS FROM users WHERE Field IN ('email_verified', 'email_verified_at', 'token_version');
SHOW TABLES WHERE Tables_in_pfe_management IN ('email_verifications', 'auth_rate_limits');
SELECT version, applied_at FROM schema_migrations WHERE version LIKE 'V14%';
```

---

## 6. Configuration Vercel (Production)

Dans **Vercel → Project Settings → Environment Variables** :
- `FRONTEND_URL=https://pfe-management-platform-green.vercel.app`
- `SMTP_HOST=smtp.gmail.com`
- `SMTP_PORT=587`
- `SMTP_SECURE=false`
- `SMTP_USER=...`
- `SMTP_PASS=...`
- `MAIL_FROM=PFE Platform <...>`
- `EMAIL_OTP_SECRET=...`
- `EMAIL_VERIFICATION_EXPIRES_MINUTES=10`
- `EMAIL_RESEND_COOLDOWN_SECONDS=60`
- `PASSWORD_RESET_EXPIRES_MINUTES=15`

---

## 7. Procédure de test manuel & diagnostic

1. Démarrer MySQL (`docker compose up -d db`), puis `cd backend && npm run dev` et `cd frontend && npm run dev`.
2. S'inscrire sur `http://localhost:5173/login` (onglet Inscription) → vérifier la réception de l'e-mail OTP et la saisie des 6 chiffres.
3. Tester `/forgot-password` → ouvrir le lien reçu → définir un nouveau mot de passe → vérifier l'e-mail de confirmation et l'invalidation des anciennes sessions.
4. **Erreurs courantes** :
   - `502 Impossible d'envoyer l'e-mail` : vérifier `SMTP_USER` / `SMTP_PASS` (mot de passe d'application Gmail).
   - `429 Patientez Xs` : cooldown de 60s actif entre deux envois OTP.
   - `400 Lien invalide ou expiré` : lien déjà utilisé ou expiré (>15 min).
