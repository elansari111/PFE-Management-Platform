[![CI - Pipeline Globale](https://github.com/elansari111/PFE-Management-Platform/actions/workflows/ci.yml/badge.svg)](https://github.com/elansari111/PFE-Management-Platform/actions/workflows/ci.yml)
[![DevSecOps - Security](https://github.com/elansari111/PFE-Management-Platform/actions/workflows/security.yml/badge.svg)](https://github.com/elansari111/PFE-Management-Platform/actions/workflows/security.yml)
[![DevSecOps - SonarQube](https://github.com/elansari111/PFE-Management-Platform/actions/workflows/sonar.yml/badge.svg)](https://github.com/elansari111/PFE-Management-Platform/actions/workflows/sonar.yml)
[![DevSecOps - OWASP ZAP](https://github.com/elansari111/PFE-Management-Platform/actions/workflows/zap.yml/badge.svg)](https://github.com/elansari111/PFE-Management-Platform/actions/workflows/zap.yml)

# PFE Management Platform

Plateforme collaborative et sécurisée dédiée à la gestion des Projets de Fin d'Études (PFE) : projets, membres, tâches (Kanban), livrables versionnés, notifications, suivi par les encadrants (réunions et évaluations). Projet de groupe du module **Projet Tutoré et DevOps**.

---

## 👥 Équipe de développement

Projet académique réalisé par une équipe de 4 personnes :

- **Yassine El Ansari** (`elansari111`)
- **Safia**
- **Salma**
- **Mohamed (Simo)**

---

## 🧱 Architecture et technologies

| Couche | Technologies |
|---|---|
| Frontend | React 18, Vite, Tailwind CSS, React Router, Axios, React Hook Form, Zod ; servi par Nginx |
| Backend | Node.js 20, Express 4, JWT (`jsonwebtoken`), `bcryptjs`, Zod, Multer (dépôt de fichiers), Swagger UI |
| Base de données | MySQL 8.4 ; migrations SQL versionnées dans `backend/db/migrations` (`V1` à `V7`), appliquées au démarrage du backend |
| Conteneurisation | Docker et Docker Compose |
| CI/CD | GitHub Actions (CI, sécurité, SonarQube, OWASP ZAP, CD vers GHCR) |
| Monitoring | Prometheus, Alertmanager, Grafana, node-exporter, cAdvisor, Loki, Promtail |

```mermaid
flowchart LR
    U([Navigateur]) --> F[Frontend React + Nginx :3000]
    F -->|API REST /api/v1| B[Backend Express :8080]
    B --> D[(MySQL 8.4)]
    B -->|/actuator/prometheus| P[Prometheus :9090]
    N[node-exporter] --> P
    C[cAdvisor] --> P
    P --> A[Alertmanager :9093]
    P --> G[Grafana :3001]
    L[Loki] --> G
    PT[Promtail] -->|logs des conteneurs| L
```

---

## 🚀 Démarrage rapide

### Prérequis

Docker Desktop (ou Docker Engine + Compose v2) et Git.

### 1. Cloner le dépôt

```bash
git clone https://github.com/elansari111/PFE-Management-Platform.git
cd PFE-Management-Platform
```

### 2. Configurer les variables d'environnement

```bash
# Windows (PowerShell) :
Copy-Item .env.example .env

# Linux / macOS / Git Bash :
cp .env.example .env
```

Ouvrir `.env` et remplacer **toutes** les valeurs d'exemple (mots de passe MySQL, `JWT_SECRET`). `JWT_SECRET` doit faire au moins 32 caractères, par exemple :

```bash
openssl rand -base64 48
```

| Variable | Rôle |
|---|---|
| `MYSQL_ROOT_PASSWORD`, `DB_NAME`, `DB_USERNAME`, `DB_PASSWORD` | Base de données MySQL |
| `JWT_SECRET`, `JWT_EXPIRATION_MS` | Signature et durée de validité des jetons JWT (24 h par défaut) |
| `CORS_ALLOWED_ORIGINS` | Origine du frontend autorisée par l'API |
| `FRONTEND_API_URL` | URL de l'API vue par le navigateur (injectée au build du frontend) |
| `GRAFANA_ADMIN_USER`, `GRAFANA_ADMIN_PASSWORD` | Compte Grafana (facultatif, `admin` / `admin` par défaut) |

> **Important** : ne jamais commiter le fichier `.env`.

### 3. Lancer l'application

```bash
docker compose up --build -d
docker compose ps
```

Attendre que `pfe-backend` et `pfe-frontend` soient `healthy`.

### 4. Accès

| Service | URL |
|---|---|
| Application | http://localhost:3000 |
| API (Swagger UI) | http://localhost:8080/swagger-ui.html |
| Spécification OpenAPI | http://localhost:8080/v3/api-docs |
| Santé du backend | http://localhost:8080/actuator/health |
| Prometheus | http://localhost:9090 |
| Alertmanager | http://localhost:9093 |
| Grafana | http://localhost:3001 |

### 5. Comptes de démonstration (environnement local uniquement)

Créés par la migration `V3` ; mot de passe : `Password123!`.

| Rôle | Email |
|---|---|
| Administrateur | `admin@pfe.local` |
| Encadrant | `supervisor@pfe.local` |
| Étudiant | `student@pfe.local` |

> Ces comptes ne doivent pas exister en production : changer leurs mots de passe ou les supprimer avant tout déploiement.

Pour arrêter l'application : `docker compose down` (ajouter `-v` pour supprimer aussi les données).

---

## 🔐 Sécurité et rôles (JWT et RBAC)

- Authentification par jeton **JWT** (`Authorization: Bearer <jeton>`), mots de passe hachés avec **bcrypt**, aucun mot de passe renvoyé par l'API.
- L'inscription publique crée toujours un compte **STUDENT** : les rôles `SUPERVISOR` et `ADMIN` sont attribués par un administrateur.
- Trois rôles : `ADMIN`, `SUPERVISOR`, `STUDENT`.

| Action | ADMIN | SUPERVISOR | STUDENT |
|---|:---:|:---:|:---:|
| Consulter projets, tâches, livrables, notifications | ✅ | ✅ | ✅ (ses projets) |
| Créer ou modifier un projet | ✅ | ✅ | ❌ |
| Supprimer un projet | ✅ | ❌ | ❌ |
| Ajouter ou retirer un membre | ✅ | ✅ | ❌ |
| Créer, modifier, supprimer une tâche | ✅ | ✅ | ❌ |
| Changer le statut d'une tâche | ✅ | ✅ | ✅ |
| Déposer un livrable | ✅ | ✅ | ✅ |
| Valider ou refuser un livrable | ✅ | ✅ | ❌ |
| Planifier réunions et évaluations | ✅ | ✅ | ❌ |
| Lister les utilisateurs | ✅ | ✅ | ❌ |
| Créer un utilisateur, changer rôle ou activation | ✅ | ❌ | ❌ |

---

## 📡 API REST (`/api/v1`)

Documentation interactive : **Swagger UI** (`/swagger-ui.html`).

| Module | Endpoints principaux |
|---|---|
| Authentification | `POST /auth/register`, `POST /auth/login`, `GET /auth/me`, `PUT /auth/me`, `PUT /auth/me/password` |
| Projets | `GET/POST /projects`, `GET/PUT/DELETE /projects/{id}` |
| Membres | `GET/POST /projects/{id}/members`, `DELETE /projects/{id}/members/{userId}` |
| Tâches | `GET/POST /tasks`, `GET/PUT/DELETE /tasks/{id}`, `PATCH /tasks/{id}/status` |
| Livrables | `POST/GET /deliverables`, `GET /deliverables/{id}/download`, `PATCH /deliverables/{id}/review`, `DELETE /deliverables/{id}` |
| Notifications | `GET /notifications`, `GET /notifications/unread-count`, `PATCH /notifications/{id}/read`, `PATCH /notifications/read-all`, `DELETE /notifications/{id}` |
| Supervision | `GET /supervision/supervisors`, `GET/POST /supervision/meetings`, `PATCH/DELETE /supervision/meetings/{id}`, `GET/POST /supervision/evaluations` |
| Utilisateurs | `GET/POST /users`, `PATCH /users/{id}/role`, `PATCH /users/{id}/active` |

Des notifications sont créées automatiquement : tâche assignée, livrable validé ou refusé, ajout à un projet.

---

## ⚙️ Intégration continue et DevSecOps (GitHub Actions)

| Workflow | Fichier | Rôle |
|---|---|---|
| CI | `ci.yml` | Backend (npm ci, ESLint, tests Vitest) et frontend (npm ci, ESLint, tests, build) en parallèle, puis verrou global `ci-status-check` |
| Sécurité | `security.yml` | Recherche de secrets (TruffleHog), Trivy sur le code et sur les images Docker (échec en cas de faille `CRITICAL`) |
| Qualité | `sonar.yml` | Analyse SonarQube du backend et du frontend, avec Quality Gate |
| DAST | `zap.yml` | Scan dynamique OWASP ZAP (frontend et API via OpenAPI) |
| CD | `cd.yml` | Construction et publication des images sur GHCR, puis déploiement SSH (voir `docs/DEPLOIEMENT.md`) |

```mermaid
flowchart TD
    T([Push / Pull Request]) --> B[backend-ci]
    T --> F[frontend-ci]
    B --> G[ci-status-check]
    F --> G
    T --> S[security.yml : secrets + Trivy]
    T --> Q[sonar.yml : SonarQube]
    T --> Z[zap.yml : OWASP ZAP]
```

### Exécution locale des vérifications

```bash
# Backend
cd backend
npm ci
npm run lint
npm test

# Frontend
cd frontend
npm ci
npm run lint
npm test
npm run build
```

---

## 📈 Monitoring et observabilité

- **Prometheus** collecte les métriques du backend (`/actuator/prometheus`), de l'hôte (node-exporter) et des conteneurs (cAdvisor).
- **Alertmanager** reçoit 5 règles d'alerte (`monitoring/prometheus/alert-rules.yml`) : backend indisponible, CPU > 80 %, mémoire > 85 %, disque < 15 %, taux d'erreurs 5xx > 5 %.
- **Loki** et **Promtail** centralisent les logs des conteneurs, consultables dans **Grafana** (Explore, source Loki, par exemple `{service="backend"}`).
- Dashboards Grafana importés depuis grafana.com : *Node Exporter Full* (ID 1860) et *cAdvisor* (ID 14282).

---

## 🚢 Déploiement continu

Le guide complet (préparation du serveur, secrets GitHub, rollback) est dans [`docs/DEPLOIEMENT.md`](docs/DEPLOIEMENT.md). Le fichier `docker-compose.prod.yml` utilise les images publiées sur GHCR.

---

## 📁 Structure du projet

```text
PFE-Management-Platform/
├── backend/                     # API Express (src/routes, middleware, services, config)
│   ├── db/migrations/           # Migrations SQL V1 à V7
│   ├── tests/                   # Tests Vitest + Supertest
│   └── Dockerfile
├── frontend/                    # Application React (Vite)
│   ├── src/                     # pages, features, components, tests
│   ├── nginx.conf
│   └── Dockerfile
├── monitoring/                  # Prometheus, Alertmanager, Grafana, Loki, Promtail
├── docs/                        # Guide de déploiement, assistant IA de suivi de stage
├── scripts/                     # Données de démonstration
├── .github/workflows/           # CI, sécurité, SonarQube, ZAP, CD
├── docker-compose.yml           # Environnement local complet
├── docker-compose.prod.yml      # Déploiement (images GHCR)
├── docker-compose.sonar.yml     # SonarQube local (facultatif)
├── ETAT_AVANCEMENT.md           # État d'avancement du projet
└── .env.example                 # Modèle des variables d'environnement
```

---

## 🔄 Workflow Git collaboratif

1. `main` : branche stable, alimentée uniquement par Pull Requests.
2. Chacun travaille sur sa branche (`dev-<prénom>` ou `feat/<fonctionnalité>`).
3. Avant de commencer : `git fetch --all`, puis `git merge origin/main` dans sa branche.
4. Ouvrir une **Pull Request vers `main`** : la CI, les scans de sécurité, SonarQube et ZAP s'exécutent automatiquement.
5. Fusionner uniquement quand tous les contrôles sont verts, après relecture par un autre membre.
6. Ne jamais commiter `.env`, `node_modules` ni les fichiers de build.