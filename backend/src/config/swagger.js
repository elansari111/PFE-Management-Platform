export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'PFE Management Platform API',
    version: '1.0.0',
    description:
      'API REST Express.js pour la gestion des Projets de Fin d’Études (PFE), tâches, livrables, utilisateurs et notifications.',
  },
  servers: [
    {
      url: 'http://localhost:8080',
      description: 'Serveur local',
    },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
    },
  },
  security: [{ bearerAuth: [] }],
  paths: {
    '/actuator/health': {
      get: {
        tags: ['Actuator'],
        summary: 'État de santé de l’API',
        security: [],
        responses: { 200: { description: 'Service opérationnel' } },
      },
    },
    '/api/v1/auth/register': {
      post: {
        tags: ['Auth'],
        summary: 'Inscription d’un étudiant',
        security: [],
        responses: { 201: { description: 'Compte créé' } },
      },
    },
    '/api/v1/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Connexion JWT',
        security: [],
        responses: { 200: { description: 'Authentifié' } },
      },
    },
    '/api/v1/auth/me': {
      get: { tags: ['Auth'], summary: 'Profil utilisateur connecté', responses: { 200: { description: 'OK' } } },
      put: { tags: ['Auth'], summary: 'Modifier son profil', responses: { 200: { description: 'Mis à jour' } } },
    },
    '/api/v1/auth/me/password': {
      put: { tags: ['Auth'], summary: 'Changer son mot de passe', responses: { 204: { description: 'Modifié' } } },
    },
    '/api/v1/projects': {
      get: { tags: ['Projects'], summary: 'Liste paginée des projets', security: [], responses: { 200: { description: 'OK' } } },
      post: { tags: ['Projects'], summary: 'Créer un projet (ADMIN/SUPERVISOR)', responses: { 201: { description: 'Créé' } } },
    },
    '/api/v1/projects/{id}': {
      get: { tags: ['Projects'], summary: 'Détail d’un projet', security: [], responses: { 200: { description: 'OK' } } },
      put: { tags: ['Projects'], summary: 'Mettre à jour un projet', responses: { 200: { description: 'OK' } } },
      delete: { tags: ['Projects'], summary: 'Supprimer un projet (ADMIN)', responses: { 204: { description: 'Supprimé' } } },
    },
    '/api/v1/projects/{projectId}/members': {
      get: { tags: ['Project Members'], summary: 'Membres d’un projet', responses: { 200: { description: 'OK' } } },
      post: { tags: ['Project Members'], summary: 'Ajouter un membre', responses: { 201: { description: 'Ajouté' } } },
    },
    '/api/v1/tasks': {
      get: { tags: ['Tasks'], summary: 'Liste paginée des tâches', responses: { 200: { description: 'OK' } } },
      post: { tags: ['Tasks'], summary: 'Créer une tâche', responses: { 201: { description: 'Créée' } } },
    },
    '/api/v1/deliverables': {
      get: { tags: ['Deliverables'], summary: 'Liste paginée des livrables', responses: { 200: { description: 'OK' } } },
      post: { tags: ['Deliverables'], summary: 'Déposer un livrable', responses: { 201: { description: 'Déposé' } } },
    },
    '/api/v1/users': {
      get: { tags: ['Users'], summary: 'Liste des utilisateurs', responses: { 200: { description: 'OK' } } },
      post: { tags: ['Users'], summary: 'Créer un utilisateur (ADMIN)', responses: { 201: { description: 'Créé' } } },
    },
    '/api/v1/notifications': {
      get: { tags: ['Notifications'], summary: 'Notifications de l’utilisateur', responses: { 200: { description: 'OK' } } },
    },
    '/api/v1/supervision/supervisors': {
      get: { tags: ['Supervision'], summary: 'Annuaire des encadrants', responses: { 200: { description: 'OK' } } },
    },
    '/api/v1/supervision/meetings': {
      get: { tags: ['Supervision'], summary: 'Liste des réunions de suivi', responses: { 200: { description: 'OK' } } },
      post: { tags: ['Supervision'], summary: 'Planifier une réunion (ADMIN/SUPERVISOR)', responses: { 201: { description: 'Créée' } } },
    },
    '/api/v1/supervision/evaluations': {
      get: { tags: ['Supervision'], summary: 'Liste des évaluations', responses: { 200: { description: 'OK' } } },
      post: { tags: ['Supervision'], summary: 'Ajouter une évaluation (ADMIN/SUPERVISOR)', responses: { 201: { description: 'Créée' } } },
    },
  },
}
