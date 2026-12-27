# Configuration & Architecture — Google Authentication (Firebase Auth)

Ce document décrit l'intégration complète de **Google Authentication** via **Firebase Authentication** (frontend) et **Firebase Admin SDK** (backend Express.js) dans la plateforme PFE Management.

---

## 1. Architecture de l'authentification Google

```mermaid
sequenceDiagram
    participant U as Navigateur (React)
    participant F as Firebase Auth (Google Popup)
    participant B as Backend Express (/api/v1/auth/google)
    participant A as Firebase Admin SDK
    participant M as MySQL (users)

    U->>F: signInWithPopup(GoogleAuthProvider)
    F-->>U: Firebase User + getIdToken()
    U->>B: POST /api/v1/auth/google { idToken }
    B->>A: verifyIdToken(idToken, checkRevoked=true)
    A-->>B: uid, email, email_verified, name, picture, provider=google.com
    B->>M: Recherche par firebase_uid puis par email
    alt Nouvel utilisateur Google
        B->>M: INSERT user (role='STUDENT', password=NULL, firebase_uid, avatar_url)
    else Utilisateur Google existant
        B->>M: Vérifie active=1, conserve rôle et données
    else Email déjà utilisé par un compte classique
        B-->>U: 409 Conflict (invitation à lier depuis /profile)
    end
    B-->>U: { token (JWT applicatif), tokenType: "Bearer", user }
```

Principes de sécurité :
- **MySQL** reste la base de données principale (aucune donnée dans Firestore/RTDB).
- Une session Firebase seule ne donne jamais accès à l'API : seul le **JWT applicatif** généré par Express après vérification via Firebase Admin est accepté par `authenticateJWT`.
- Le rôle est attribué **exclusivement côté serveur** (`STUDENT` pour toute nouvelle inscription Google ; `ADMIN` et `SUPERVISOR` ne sont jamais attribués publiquement et nécessitent une association explicite depuis `/profile` après authentification classique).

---

## 2. Dépendances utilisées

- **Frontend** (`frontend/package.json`) : `firebase` (SDK modulaire v11+ : `firebase/app`, `firebase/auth`).
- **Backend** (`backend/package.json`) : `firebase-admin` (`firebase-admin/app`, `firebase-admin/auth`).

---

## 3. Variables d'environnement nécessaires

### Frontend (`frontend/.env`)
Voir le modèle [frontend/.env.example](frontend/.env.example) :
```env
VITE_API_BASE_URL=http://localhost:8080/api/v1
VITE_USE_MOCK=false
VITE_PORT=5173
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=pfe-platform-85550.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=pfe-platform-85550
VITE_FIREBASE_STORAGE_BUCKET=pfe-platform-85550.firebasestorage.app
VITE_FIREBASE_MESSAGING_SENDER_ID=15621650247
VITE_FIREBASE_APP_ID=...
VITE_FIREBASE_MEASUREMENT_ID=...
```

### Backend (`backend/.env`)
Voir le modèle [backend/.env.example](backend/.env.example) :
```env
PORT=8080
DB_HOST=localhost
DB_PORT=3307
DB_NAME=pfe_management
DB_URL=jdbc:mysql://localhost:3307/pfe_management?useSSL=false&allowPublicKeyRetrieval=true&serverTimezone=UTC
DB_USERNAME=pfe_user
DB_PASSWORD=...
JWT_SECRET=...
JWT_EXPIRATION_MS=86400000
CORS_ALLOWED_ORIGINS=http://localhost:3000,http://localhost:5173
FIREBASE_PROJECT_ID=pfe-platform-85550
GOOGLE_APPLICATION_CREDENTIALS=C:/Users/MSI/firebase-keys/firebase-admin.json
```

---

## 4. Configuration locale Windows

1. Placer le fichier de clé privée Firebase Admin en dehors du dépôt Git, par exemple :
   `C:\Users\MSI\firebase-keys\firebase-admin.json`
2. Renseigner `GOOGLE_APPLICATION_CREDENTIALS=C:/Users/MSI/firebase-keys/firebase-admin.json` dans `backend/.env` (jamais codé en dur dans le code source).
3. Vérifier que `backend/.env` et `frontend/.env` sont bien ignorés par `.gitignore`.
4. Dans la console Firebase (**Authentication → Settings → Authorized domains**), s'assurer que `localhost` (et `127.0.0.1` si utilisé) est autorisé.

---

## 5. Migrations MySQL

La migration non destructive [backend/db/migrations/V13__add_google_auth_fields.sql](backend/db/migrations/V13__add_google_auth_fields.sql) :
- Ajoute `firebase_uid VARCHAR(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL` avec contrainte `UNIQUE (uq_users_firebase_uid)` (comparaison sensible à la casse).
- Ajoute `avatar_url VARCHAR(500) NULL`.
- Modifie `password VARCHAR(255) NULL` pour autoriser les comptes Google sans mot de passe local tout en préservant les mots de passe existants.

Elle est exécutée automatiquement au démarrage du backend via `runMigrations()` dans `backend/src/config/db.js`.

---

## 6. Commandes de démarrage

### Démarrage local (Node.js)
1. Démarrer MySQL (ou via Docker : `docker compose up -d db`).
2. Démarrer le backend :
   ```powershell
   cd backend
   npm run dev
   ```
3. Démarrer le frontend :
   ```powershell
   cd frontend
   npm run dev
   ```

### Tests automatisés
```powershell
# Backend (Vitest + Supertest + ESLint)
cd backend
npm test
npm run lint

# Frontend (Vitest + Testing Library + ESLint + Build)
cd frontend
npm test
npm run lint
npm run build
```

---

## 7. Procédure de test manuel

1. Ouvrir `http://localhost:5173/login` (ou `http://localhost:3000/login`).
2. Cliquer sur **Continuer avec Google** → sélectionner un nouveau compte Google → vérifier la redirection vers `/dashboard` avec le rôle `STUDENT`.
3. Rafraîchir la page → vérifier la persistance de la session.
4. Cliquer sur **Se déconnecter** → vérifier la déconnexion applicative et Firebase.
5. Tester l'association sécurisée : se connecter avec un compte classique (`supervisor@pfe.local` / `admin@pfe.local`), aller sur **Mon profil** (`/profile`), cliquer sur **Associer mon compte Google** avec un compte Google ayant le même e-mail.

---

## 8. Déploiement en production

1. **Domaines autorisés Firebase** : ajouter votre domaine de production (ex. `pfe.mondomaine.com`) dans **Firebase Console → Authentication → Settings → Authorized domains**.
2. **CORS** : ajouter l'origine HTTPS de production dans `CORS_ALLOWED_ORIGINS`.
3. **Credentials Firebase Admin sécurisés** :
   - Ne **jamais** inclure le fichier JSON dans l'image Docker ni dans Git.
   - Monter le secret en lecture seule dans le conteneur (Docker Secret, Kubernetes Secret, Azure Key Vault, GCP Secret Manager) et pointer `GOOGLE_APPLICATION_CREDENTIALS` vers le chemin monté (ex. `/run/secrets/firebase-admin.json`).
   - Sur Google Cloud (Cloud Run / GKE), `applicationDefault()` utilise automatiquement le compte de service IAM associé sans fichier JSON.

---

## 9. Erreurs fréquentes et solutions

| Erreur | Cause probable | Solution |
|---|---|---|
| `auth/unauthorized-domain` | Domaine absent de Firebase Console | Ajouter le domaine (`localhost` ou prod) dans **Authorized domains**. |
| `auth/popup-blocked` | Bloqueur de popups actif | Autoriser les popups pour l'application dans le navigateur. |
| `503 Credentials Firebase Admin indisponibles` | `GOOGLE_APPLICATION_CREDENTIALS` manquant ou chemin invalide | Vérifier le chemin dans `backend/.env` et l'accès en lecture au fichier JSON. |
| `409 Un compte existe déjà avec cette adresse e-mail` | Un compte email/mot de passe existe déjà | Se connecter avec le mot de passe, puis associer Google depuis `/profile`. |
| `401 Ce compte utilisateur est désactivé` | `users.active = 0` en base MySQL | Réactiver le compte via l'interface Admin. |
