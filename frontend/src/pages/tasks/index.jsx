import { collectPages } from '../../services/collectPages'
import { useState, useEffect, useCallback, useRef } from 'react'
import { RefreshCw, Calendar, User, Folder, CheckSquare, Plus } from 'lucide-react'
import {
  Button,
  Badge,
  Skeleton,
  EmptyState,
  ErrorState,
  Modal,
  Input,
  Select,
  useToast,
} from '../../components/ui'
import { taskService } from '../../features/tasks'
import { projectService } from '../../features/projects'
import { useAuth } from '../../context/useAuth'
import { ROLES } from '../../utils/constants'

const COLUMNS = [
  { key: 'TODO', label: 'À faire', accent: 'border-t-slate-400' },
  { key: 'IN_PROGRESS', label: 'En cours', accent: 'border-t-blue-500' },
  { key: 'DONE', label: 'Terminé', accent: 'border-t-emerald-500' },
  { key: 'BLOCKED', label: 'Bloqué', accent: 'border-t-rose-500' },
]

const PRIORITIES = {
  LOW: { label: 'Basse', variant: 'default' },
  MEDIUM: { label: 'Moyenne', variant: 'primary' },
  HIGH: { label: 'Haute', variant: 'warning' },
  URGENT: { label: 'Urgente', variant: 'danger' },
}

const PRIORITY_OPTIONS = Object.entries(PRIORITIES).map(([value, p]) => ({ value, label: p.label }))

const EMPTY_FORM = {
  title: '',
  description: '',
  projectId: '',
  assignedToId: '',
  priority: 'MEDIUM',
  dueDate: '',
}

function todayISO() {
  return new Date().toISOString().slice(0, 10)
}

function NewTaskModal({ isOpen, onClose, onCreated }) {
  const toast = useToast()
  const [form, setForm] = useState(EMPTY_FORM)
  const [errors, setErrors] = useState({})
  const [projects, setProjects] = useState([])
  const [members, setMembers] = useState([])
  const [isSubmitting, setIsSubmitting] = useState(false)

  const setField = (name, value) => setForm((prev) => ({ ...prev, [name]: value }))

  // À l'ouverture : formulaire vierge et liste des projets
  useEffect(() => {
    if (!isOpen) return undefined
    let cancelled = false
    setForm(EMPTY_FORM)
    setErrors({})
    setMembers([])
    projectService
      .getProjects({ page: 0, size: 100 })
      .then((result) => {
        if (!cancelled) setProjects(result?.content || [])
      })
      .catch((err) => {
        if (!cancelled)
          toast.error('Projets indisponibles', err.message || 'Impossible de charger les projets.')
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen])

  // Quand le projet change : membres du projet (personnes assignables)
  useEffect(() => {
    if (!form.projectId) {
      setMembers([])
      return undefined
    }
    let cancelled = false
    taskService
      .getProjectMembers(form.projectId)
      .then((result) => {
        if (!cancelled) setMembers(Array.isArray(result) ? result : [])
      })
      .catch(() => {
        if (!cancelled) setMembers([])
      })
    return () => {
      cancelled = true
    }
  }, [form.projectId])

  const validate = () => {
    const next = {}
    if (!form.title.trim()) next.title = 'Le titre est obligatoire.'
    else if (form.title.trim().length > 200)
      next.title = 'Le titre ne doit pas dépasser 200 caractères.'
    if (!form.projectId) next.projectId = 'Choisissez un projet.'
    if (form.dueDate && form.dueDate < todayISO())
      next.dueDate = "L'échéance ne peut pas être dans le passé."
    setErrors(next)
    return Object.keys(next).length === 0
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!validate()) return

    const payload = {
      title: form.title.trim(),
      status: 'TODO',
      priority: form.priority,
      projectId: Number(form.projectId),
    }
    if (form.description.trim()) payload.description = form.description.trim()
    if (form.dueDate) payload.dueDate = form.dueDate
    if (form.assignedToId) payload.assignedToId = Number(form.assignedToId)

    setIsSubmitting(true)
    try {
      await taskService.createTask(payload)
      toast.success('Tâche créée', `« ${payload.title} » a été ajoutée dans la colonne À faire.`)
      onCreated?.()
      onClose()
    } catch (err) {
      toast.error('Création refusée', err.message || 'Impossible de créer la tâche.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Nouvelle tâche"
      description="La tâche sera ajoutée dans la colonne À faire."
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" form="new-task-form" isLoading={isSubmitting}>
            Créer la tâche
          </Button>
        </>
      }
    >
      <form id="new-task-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        <Input
          label="Titre"
          name="task-title"
          required
          value={form.title}
          onChange={(e) => setField('title', e.target.value)}
          error={errors.title}
          placeholder="Ex. : Rédiger le rapport intermédiaire"
        />

        <div className="space-y-1.5">
          <label
            htmlFor="task-description"
            className="block text-xs font-semibold text-slate-700 tracking-wide"
          >
            Description
          </label>
          <textarea
            id="task-description"
            rows={3}
            value={form.description}
            onChange={(e) => setField('description', e.target.value)}
            className="block w-full rounded-lg border border-[#E2E8F0] p-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/30"
          />
        </div>

        <Select
          label="Projet"
          name="task-project"
          required
          placeholder="Choisir un projet"
          value={form.projectId}
          onChange={(e) =>
            setForm((prev) => ({ ...prev, projectId: e.target.value, assignedToId: '' }))
          }
          options={projects.map((p) => ({ value: String(p.id), label: p.title }))}
          error={errors.projectId}
        />

        <Select
          label="Assignée à"
          name="task-assignee"
          value={form.assignedToId}
          onChange={(e) => setField('assignedToId', e.target.value)}
          disabled={!form.projectId}
          helperText="Membres du projet uniquement (facultatif)."
        >
          <option value="">Non assignée</option>
          {members.map((m) => (
            <option key={m.userId} value={String(m.userId)}>
              {[m.firstName, m.lastName].filter(Boolean).join(' ') || m.email}
            </option>
          ))}
        </Select>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Select
            label="Priorité"
            name="task-priority"
            value={form.priority}
            onChange={(e) => setField('priority', e.target.value)}
            options={PRIORITY_OPTIONS}
          />
          <Input
            label="Échéance"
            name="task-due-date"
            type="date"
            min={todayISO()}
            value={form.dueDate}
            onChange={(e) => setField('dueDate', e.target.value)}
            error={errors.dueDate}
          />
        </div>
      </form>
    </Modal>
  )
}

function getAssigneeName(task) {
  const a = task.assignedTo
  if (a && typeof a === 'object') {
    const full = a.fullName || [a.firstName, a.lastName].filter(Boolean).join(' ')
    if (full) return full
  }
  if (task.assignedToName) return task.assignedToName
  if (task.assigneeName) return task.assigneeName
  if (task.assignedToId) return `Utilisateur #${task.assignedToId}`
  if (typeof a === 'number') return `Utilisateur #${a}`
  return 'Non assignée'
}

function getProjectName(task) {
  return (
    task.projectTitle || task.project?.title || (task.projectId ? `Projet #${task.projectId}` : '')
  )
}

function isOverdue(task) {
  if (!task.dueDate || task.status === 'DONE') return false
  return task.dueDate < new Date().toISOString().slice(0, 10)
}

function TaskCard({ task, onStatusChange, isUpdating }) {
  const priority = PRIORITIES[task.priority]
  const overdue = isOverdue(task)

  return (
    <div className="bg-white border border-[#E2E8F0] rounded-lg p-3.5 shadow-xs space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <h4 className="text-sm font-semibold text-slate-800 leading-snug">{task.title}</h4>
        {priority && (
          <Badge variant={priority.variant} size="sm">
            {priority.label}
          </Badge>
        )}
      </div>

      {task.description && (
        <p className="text-xs text-slate-500 leading-relaxed line-clamp-2">{task.description}</p>
      )}

      <div className="space-y-1 text-[11px] text-slate-500">
        {getProjectName(task) && (
          <div className="flex items-center gap-1.5">
            <Folder className="w-3 h-3 shrink-0" />
            <span className="truncate">{getProjectName(task)}</span>
          </div>
        )}
        <div className="flex items-center gap-1.5">
          <User className="w-3 h-3 shrink-0" />
          <span className="truncate">{getAssigneeName(task)}</span>
        </div>
        {task.dueDate && (
          <div
            className={`flex items-center gap-1.5 ${overdue ? 'text-rose-600 font-semibold' : ''}`}
          >
            <Calendar className="w-3 h-3 shrink-0" />
            <span>
              {task.dueDate}
              {overdue ? ' (en retard)' : ''}
            </span>
          </div>
        )}
      </div>

      <select
        aria-label={`Changer le statut de la tâche ${task.title}`}
        value={task.status}
        disabled={isUpdating}
        onChange={(e) => onStatusChange(task, e.target.value)}
        className="w-full text-xs border border-[#E2E8F0] rounded-md px-2 py-1.5 bg-slate-50 text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A] disabled:opacity-50"
      >
        {COLUMNS.map((c) => (
          <option key={c.key} value={c.key}>
            {c.label}
          </option>
        ))}
      </select>
    </div>
  )
}

export function TasksPage() {
  const toast = useToast()
  const auth = useAuth()
  const canCreate = [ROLES.ADMIN, ROLES.SUPERVISOR].includes(auth?.user?.role)
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [tasks, setTasks] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState(null)
  const [updatingId, setUpdatingId] = useState(null)

  // Évite les mises à jour d'état après le démontage du composant
  const isMountedRef = useRef(true)
  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
    }
  }, [])

  const loadTasks = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    try {
      const result = await collectPages((page) => taskService.getTasks({ page }))
      if (!isMountedRef.current) return
      setTasks(result)
    } catch (err) {
      if (!isMountedRef.current) return
      setError(err.message || 'Impossible de charger les tâches.')
    } finally {
      if (isMountedRef.current) setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    loadTasks()
  }, [loadTasks])

  const handleStatusChange = async (task, newStatus) => {
    if (newStatus === task.status) return
    setUpdatingId(task.id)
    try {
      const updated = await taskService.updateTaskStatus(task.id, newStatus)
      if (!isMountedRef.current) return
      setTasks((prev) =>
        prev.map((t) =>
          t.id === task.id ? { ...t, ...updated, status: updated?.status || newStatus } : t,
        ),
      )
      toast.success(
        'Statut mis à jour',
        `« ${task.title} » est maintenant dans la colonne choisie.`,
      )
    } catch (err) {
      if (!isMountedRef.current) return
      toast.error('Modification refusée', err.message || 'Impossible de changer le statut.')
    } finally {
      if (isMountedRef.current) setUpdatingId(null)
    }
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <h1 className="text-2xl font-extrabold text-[#1E3A8A] tracking-tight">
              Tâches & Kanban
            </h1>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-blue-100 text-[#1E3A8A]">
              {tasks.length} au total
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Suivi des tâches par statut. Vous ne voyez que les tâches de vos projets.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {canCreate && (
            <Button
              size="sm"
              onClick={() => setIsCreateOpen(true)}
              leftIcon={<Plus className="w-3.5 h-3.5" />}
            >
              Nouvelle tâche
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={loadTasks}
            title="Rafraîchir les données"
            leftIcon={<RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />}
          >
            Actualiser
          </Button>
        </div>
      </div>

      {canCreate && (
        <NewTaskModal
          isOpen={isCreateOpen}
          onClose={() => setIsCreateOpen(false)}
          onCreated={loadTasks}
        />
      )}

      {error ? (
        <ErrorState title="Chargement impossible" message={error} onRetry={loadTasks} />
      ) : isLoading ? (
        <div
          className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4"
          data-testid="tasks-loading"
        >
          {COLUMNS.map((c) => (
            <Skeleton key={c.key} className="h-64 rounded-xl" />
          ))}
        </div>
      ) : tasks.length === 0 ? (
        <EmptyState
          icon={CheckSquare}
          title="Aucune tâche à afficher"
          description="Aucune tâche n'existe encore dans vos projets, ou vous n'êtes membre d'aucun projet."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
          {COLUMNS.map((col) => {
            const colTasks = tasks.filter((t) => t.status === col.key)
            return (
              <section
                key={col.key}
                aria-label={`Colonne ${col.label}`}
                className={`bg-slate-50 border border-[#E2E8F0] border-t-4 ${col.accent} rounded-xl p-3 space-y-3`}
              >
                <div className="flex items-center justify-between px-1">
                  <h3 className="text-sm font-bold text-slate-700">{col.label}</h3>
                  <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-white border border-[#E2E8F0] text-slate-600">
                    {colTasks.length}
                  </span>
                </div>

                {colTasks.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-6">Aucune tâche</p>
                ) : (
                  colTasks.map((task) => (
                    <TaskCard
                      key={task.id}
                      task={task}
                      onStatusChange={handleStatusChange}
                      isUpdating={updatingId === task.id}
                    />
                  ))
                )}
              </section>
            )
          })}
        </div>
      )}
    </div>
  )
}

export default TasksPage
