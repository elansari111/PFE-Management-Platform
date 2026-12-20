# État d'avancement du projet — Plateforme PFE

*Dernière mise à jour : 20 décembre 2026.*

## 1. Vue synthétique

| Domaine | État | Remarques |
|---|:---:|---|
| Authentification, profil, rôles (RBAC) | ✅ | JWT, bcrypt, rôles ADMIN / SUPERVISOR / STUDENT |
| Projets et membres | ✅ | CRUD, ajout et retrait de membres depuis l'interface |
| Tâches (Kanban) | ✅ | Création par ADMIN / SUPERVISOR, changement de statut par tous |
| Livrables versionnés | ✅ | Dépôt, versions, relecture (validé / refusé), téléchargement |
| Notifications | ✅ | Tâche assignée, livrable relu, ajout à un projet ; compteur en temps réel |
| Supervision (encadrants) | ✅ | Réunions et évaluations |
| Administration des utilisateurs | ✅ | Création, rôle, activation |
| Profil et paramètres | ✅ | Modification du nom et du mot de passe |
| Tableau de bord | ✅ | Indicateurs et fil d'activité |
| Docker Compose | ✅ | Application, base, monitoring |
| CI GitHub Actions | ✅ | ESLint, tests, build, verrou global |
| DevSecOps | ✅ | TruffleHog, Trivy, SonarQube (Quality Gate), OWASP ZAP |
| Monitoring et alerting | ✅ | Prometheus, Grafana, Loki, 5 règles d'alerte |
| Déploiement continu (CD) | 🟡 | Workflow prêt ; serveur et secrets GitHub à configurer |
| Récupération du mot de passe | ❌ | Non réalisée |
| Assistant IA | 🟡 | Spécification rédigée (`docs/assistant-ia-suivi-stage.md`) ; page encore vide |

Légende : ✅ terminé · 🟡 partiel · ❌ à faire.

## 2. Détail des réalisations

### A. Backend Express (`backend/`)

- API REST versionnée `/api/v1`, 7 modules : authentification, projets (et membres), tâches, livrables, utilisateurs, notifications, supervision.
- Contrôle d'accès par rôle sur chaque route sensible, validation des entrées avec Zod, gestion centralisée des erreurs.
- Documentation OpenAPI (Swagger UI) et points de santé et de métriques (`/actuator/health`, `/actuator/prometheus`).
- Dépôt de fichiers (Multer) avec versionnement des livrables.

### B. Base de données MySQL

- 7 migrations SQL (`backend/db/migrations`) appliquées automatiquement au démarrage : utilisateurs, projets, membres, tâches, livrables, notifications, réunions et évaluations de supervision.
- Comptes de démonstration pour l'environnement local (migration `V3`).

### C. Frontend React (`frontend/`)

- Pages : connexion et inscription, tableau de bord, projets, tâches (Kanban), livrables, utilisateurs, supervision, notifications, profil, paramètres.
- Gestion des membres d'un projet et création de tâches depuis l'interface.
- Cloche de notifications avec compteur de non lues, rafraîchi automatiquement.

### D. Qualité et tests

- Backend : 4 fichiers de tests (Vitest + Supertest), soit 21 tests couvrant l'authentification, les projets, la supervision, les tâches, les livrables et les notifications.
- Frontend : 10 fichiers de tests (Vitest + Testing Library).
- ESLint sur le backend et le frontend, analyse SonarQube avec Quality Gate.

### E. CI/CD et DevSecOps (GitHub Actions)

- `ci.yml` : backend et frontend en parallèle, puis verrou global.
- `security.yml` : recherche de secrets, Trivy sur le code et sur les images Docker (blocage sur faille `CRITICAL`).
- `sonar.yml` : SonarQube avec Quality Gate bloquant.
- `zap.yml` : scan OWASP ZAP du frontend et de l'API.
- `cd.yml` : construction et publication des images sur GHCR, déploiement SSH avec rollback (guide : `docs/DEPLOIEMENT.md`).

### F. Monitoring et observabilité

- Prometheus (backend, hôte, conteneurs), Alertmanager, Grafana, Loki et Promtail dans `docker-compose.yml`.
- 5 règles d'alerte : backend indisponible, CPU, mémoire, disque, taux d'erreurs 5xx.
- Dashboards Grafana : Node Exporter Full et cAdvisor.

## 3. Reste à faire

| Priorité | Tâche | Détail |
|:---:|---|---|
| 1 | Récupération du mot de passe | Route « mot de passe oublié » et page associée |
| 2 | Assistant IA | Implémenter la page selon `docs/assistant-ia-suivi-stage.md` |
| 3 | Serveur de déploiement | Fournir une VM, créer les secrets et variables GitHub, tester le CD |
| 4 | Protection de `main` | À configurer par le propriétaire du dépôt (Pull Request obligatoire, contrôles requis) |
| 5 | Dashboard Grafana du backend | Créer un dashboard Node.js adapté (le dashboard JVM n'est plus pertinent) |
| 6 | Destinataire des alertes | Configurer un récepteur dans Alertmanager (e-mail ou webhook) |
| 7 | Livrables du module | Diagrammes UML, rapport final avec captures, présentation, adaptation du cahier des charges |

## 4. Points d'attention

- **Secret JWT** : si `JWT_SECRET` n'est pas défini, le backend utilise un secret de développement. Toujours le définir (32 caractères minimum), surtout en production.
- **Comptes de démonstration** : à supprimer ou à sécuriser avant un déploiement réel.
- **Alertes** : Alertmanager n'a pas encore de destinataire ; les alertes sont visibles dans l'interface de Prometheus et d'Alertmanager seulement.
- **Cahier des charges** : le projet utilise React (JavaScript), Express (Node.js) et MySQL ; le cahier doit être mis à jour en conséquence.

## 5. Tester l'état actuel en local

```bash
# 1. Variables d'environnement
cp .env.example .env        # puis remplacer les valeurs d'exemple

# 2. Lancer toute la pile
docker compose up --build -d
docker compose ps

# 3. Tests
cd backend  && npm ci && npm test
cd ../frontend && npm ci && npm test
```

- Application : http://localhost:3000 (compte `admin@pfe.local` / `Password123!`).
- Swagger UI : http://localhost:8080/swagger-ui.html.
- Monitoring : Prometheus http://localhost:9090, Grafana http://localhost:3001.