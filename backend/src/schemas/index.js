import { z } from 'zod'

export const RoleEnum = z.enum(['ADMIN', 'SUPERVISOR', 'STUDENT'])
export const ProjectStatusEnum = z.enum([
  'PROPOSED',
  'PENDING',
  'APPROVED',
  'IN_PROGRESS',
  'COMPLETED',
  'ARCHIVED',
])
export const TaskStatusEnum = z.enum(['TODO', 'IN_PROGRESS', 'DONE', 'BLOCKED'])
export const TaskPriorityEnum = z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT'])
export const DeliverableTypeEnum = z.enum([
  'CAHIER_DES_CHARGES',
  'RAPPORT_INTERMEDIAIRE',
  'RAPPORT_FINAL',
  'PRESENTATION',
  'AUTRE',
])
export const DeliverableStatusEnum = z.enum(['SUBMITTED', 'APPROVED', 'REJECTED'])

export const registerSchema = z.object({
  firstName: z.string().trim().min(2, 'Le prénom doit contenir au moins 2 caractères').max(100),
  lastName: z.string().trim().min(2, 'Le nom doit contenir au moins 2 caractères').max(100),
  email: z.string().trim().email('Adresse email invalide').max(180),
  password: z.string().min(8, 'Le mot de passe doit contenir au moins 8 caractères').max(100),
})

export const verifyEmailSchema = z.object({
  email: z.string().trim().email('Adresse email invalide').max(180),
  otp: z.string().trim().regex(/^\d{6}$/, 'Le code de vérification doit contenir 6 chiffres'),
})

export const resendVerificationSchema = z.object({
  email: z.string().trim().email('Adresse email invalide').max(180),
})

export const loginSchema = z.object({
  email: z.string().trim().email('Adresse email invalide'),
  password: z.string().min(1, 'Le mot de passe est obligatoire'),
})

export const googleAuthSchema = z.object({
  idToken: z.string().trim().min(20, 'Jeton Google manquant ou invalide').max(4096),
})

export const updateProfileSchema = z.object({
  firstName: z.string().trim().min(2, 'Le prénom doit contenir au moins 2 caractères').max(100),
  lastName: z.string().trim().min(2, 'Le nom doit contenir au moins 2 caractères').max(100),
})

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Le mot de passe actuel est obligatoire'),
  newPassword: z.string().min(8, 'Le nouveau mot de passe doit contenir au moins 8 caractères').max(100),
})

export const projectCreateSchema = z.object({
  title: z.string().trim().min(3, 'Le titre doit contenir au moins 3 caractères').max(200),
  description: z.string().trim().max(5000).optional().nullable(),
  status: ProjectStatusEnum.optional().default('PROPOSED'),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format de date attendu : YYYY-MM-DD').optional().nullable(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format de date attendu : YYYY-MM-DD').optional().nullable(),
  githubUrl: z.string().trim().max(300).optional().nullable(),
  category: z.string().trim().max(100).optional().nullable(),
  technologies: z.string().trim().max(300).optional().nullable(),
})

export const projectUpdateSchema = projectCreateSchema.extend({
  status: ProjectStatusEnum,
})

export const projectMemberSchema = z.object({
  userId: z.coerce.number().int().positive('userId invalide'),
})

export const taskCreateSchema = z.object({
  title: z.string().trim().min(2, 'Le titre doit contenir au moins 2 caractères').max(200),
  description: z.string().trim().max(5000).optional().nullable(),
  status: TaskStatusEnum.optional().default('TODO'),
  priority: TaskPriorityEnum.optional().default('MEDIUM'),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format de date attendu : YYYY-MM-DD').optional().nullable(),
  projectId: z.coerce.number().int().positive('projectId est obligatoire'),
  assignedToId: z.coerce.number().int().positive().optional().nullable(),
})

export const taskUpdateSchema = z.object({
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().max(5000).optional().nullable(),
  status: TaskStatusEnum,
  priority: TaskPriorityEnum,
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format de date attendu : YYYY-MM-DD').optional().nullable(),
  assignedToId: z.coerce.number().int().positive().optional().nullable(),
})

export const taskStatusSchema = z.object({
  status: TaskStatusEnum,
})

export const deliverableReviewSchema = z.object({
  status: z.enum(['APPROVED', 'REJECTED']),
  comment: z.string().trim().max(2000).optional().nullable(),
})

export const userCreateSchema = z.object({
  firstName: z.string().trim().min(2).max(100),
  lastName: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(180),
  password: z.string().min(8).max(100),
  role: RoleEnum,
})

export const userRoleUpdateSchema = z.object({
  role: RoleEnum,
})

export const userActiveUpdateSchema = z.object({
  active: z.boolean(),
})

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Adresse email invalide'),
})

export const resetPasswordSchema = z.object({
  token: z.string().min(1, 'Lien invalide'),
  password: z.string().min(8, 'Le mot de passe doit contenir au moins 8 caractères').max(100),
})

export const requestDecisionSchema = z.object({
  decision: z.enum(['ACCEPTED', 'REJECTED']),
})
