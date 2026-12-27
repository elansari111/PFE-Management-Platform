import { useState, useEffect, useCallback } from 'react'
import {
  Calendar,
  Users,
  CheckSquare,
  FileText,
  Clock,
  FolderGit2,
  UserPlus,
  Trash2,
} from 'lucide-react'
import { Modal, Button, Badge, Select, useToast } from '../../../components/ui'
import { useAuth } from '../../../context/useAuth'
import { isMockEnabled } from '../../../mocks'
import { STATUS_LABELS } from '../statusLabels'
import { projectService } from '../projectService'
import { userService } from '../../users/userService'

export function ProjectDetailModal({ isOpen, onClose, project, onEdit }) {
  const { user } = useAuth()
  const toast = useToast()
  const canManageMembers =
    !isMockEnabled() && (user?.role === 'ADMIN' || user?.role === 'SUPERVISOR')

  const [members, setMembers] = useState([])
  const [availableUsers, setAvailableUsers] = useState([])
  const [selectedUserId, setSelectedUserId] = useState('')
  const [loadingMembers, setLoadingMembers] = useState(false)

  const fetchMembers = useCallback(async () => {
    if (!project?.id || isMockEnabled()) return
    setLoadingMembers(true)
    try {
      const list = await projectService.getProjectMembers(project.id)
      setMembers(Array.isArray(list) ? list : [])
    } catch {
      setMembers([])
    } finally {
      setLoadingMembers(false)
    }
  }, [project?.id])

  useEffect(() => {
    if (!isOpen || !project?.id) return
    fetchMembers()
    if (canManageMembers) {
      userService
        .getUsers({ size: 100 })
        .then((res) => setAvailableUsers(res?.content || []))
        .catch(() => setAvailableUsers([]))
    }
  }, [isOpen, project?.id, canManageMembers, fetchMembers])

  if (!project) return null

  const handleAddMember = async () => {
    if (!selectedUserId) return
    try {
      await projectService.addProjectMember(project.id, Number(selectedUserId))
      toast.success('Membre ajouté au projet.')
      setSelectedUserId('')
      await fetchMembers()
    } catch (err) {
      toast.error(err?.message || 'Impossible d’ajouter ce membre.')
    }
  }

  const handleRemoveMember = async (userId) => {
    try {
      await projectService.removeProjectMember(project.id, userId)
      toast.success('Membre retiré du projet.')
      await fetchMembers()
    } catch (err) {
      toast.error(err?.message || 'Impossible de retirer ce membre.')
    }
  }

  const isStudent = !isMockEnabled() && user?.role === 'STUDENT'
  const isAlreadyMember = members.some((m) => m.userId === user?.id)

  const handleJoinProject = async () => {
    try {
      await projectService.joinProject(project.id)
      toast.success('Demande envoyée à l’encadrement.')
      await fetchMembers()
    } catch (err) {
      toast.error(err?.message || 'Impossible d’envoyer la demande.')
    }
  }

  const statusVariant = (status) => {
    switch (status) {
      case 'APPROVED':
        return 'accent'
      case 'IN_PROGRESS':
        return 'primary'
      case 'COMPLETED':
        return 'success'
      case 'PENDING':
        return 'warning'
      case 'PROPOSED':
        return 'default'
      default:
        return 'outline'
    }
  }

  const formatDate = (dateStr) => {
    if (!dateStr) return 'Non définie'
    try {
      const date = new Date(dateStr)
      return date.toLocaleDateString('fr-FR', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      })
    } catch {
      return dateStr
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Détails du Projet PFE"
      description={`Identifiant unique : #${project.id}`}
      size="lg"
      footer={
        <div className="flex items-center justify-between w-full">
          <span className="text-xs text-slate-400">
            Dernière mise à jour : {formatDate(project.updatedAt || project.createdAt)}
          </span>
          <div className="flex items-center space-x-2">
            <Button variant="outline" size="sm" onClick={onClose}>
              Fermer
            </Button>
            {isStudent && !isAlreadyMember && (
              <Button variant="primary" size="sm" onClick={handleJoinProject}>
                Demander à rejoindre
              </Button>
            )}
            {onEdit && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  onClose()
                  onEdit(project)
                }}
              >
                Modifier le projet
              </Button>
            )}
          </div>
        </div>
      }
    >
      <div className="space-y-6">
        {/* En-tête : Titre & Statut */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 p-4 rounded-xl bg-slate-50 border border-[#E2E8F0]">
          <div className="space-y-1">
            <div className="flex items-center space-x-2">
              <FolderGit2 className="w-5 h-5 text-[#1E3A8A]" />
              <h4 className="text-base sm:text-lg font-bold text-[#1E3A8A]">{project.title}</h4>
            </div>
            <p className="text-xs text-slate-500">
              Créé le {formatDate(project.createdAt)}
            </p>
            {project.githubUrl && (
              <a
                href={project.githubUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-[#0DAD98] hover:underline"
              >
                {project.githubUrl}
              </a>
            )}
          </div>
          <Badge variant={statusVariant(project.status)} size="md" dot>
            {STATUS_LABELS[project.status] || project.status}
          </Badge>
        </div>

        {(project.category || project.technologies) && (
          <div className="flex flex-wrap items-center gap-2">
            {project.category && <Badge variant="primary">{project.category}</Badge>}
            {(project.technologies || '')
              .split(',')
              .map((t) => t.trim())
              .filter(Boolean)
              .map((t) => (
                <Badge key={t} variant="outline">
                  {t}
                </Badge>
              ))}
          </div>
        )}

        {/* Description */}
        <div className="space-y-2">
          <h5 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
            Description du sujet
          </h5>
          <div className="p-4 rounded-xl bg-white border border-[#E2E8F0] text-xs sm:text-sm text-slate-700 leading-relaxed">
            {project.description ? (
              <p className="whitespace-pre-line">{project.description}</p>
            ) : (
              <p className="text-slate-400 italic">Aucune description détaillée renseignée.</p>
            )}
          </div>
        </div>

        {/* Métriques et indicateurs clés */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 rounded-xl bg-white border border-[#E2E8F0] shadow-2xs space-y-1">
            <div className="flex items-center space-x-2 text-slate-500 text-xs">
              <Users className="w-4 h-4 text-[#1E3A8A]" />
              <span>Membres assignés</span>
            </div>
            <p className="text-xl font-bold text-slate-900">
              {project.membersCount ?? 0}{' '}
              <span className="text-xs font-normal text-slate-500">étudiant(s)</span>
            </p>
          </div>

          <div className="p-4 rounded-xl bg-white border border-[#E2E8F0] shadow-2xs space-y-1">
            <div className="flex items-center space-x-2 text-slate-500 text-xs">
              <CheckSquare className="w-4 h-4 text-emerald-600" />
              <span>Tâches associées</span>
            </div>
            <p className="text-xl font-bold text-slate-900">
              {project.tasksCount ?? 0}{' '}
              <span className="text-xs font-normal text-slate-500">tâche(s)</span>
            </p>
          </div>

          <div className="p-4 rounded-xl bg-white border border-[#E2E8F0] shadow-2xs space-y-1">
            <div className="flex items-center space-x-2 text-slate-500 text-xs">
              <FileText className="w-4 h-4 text-[#0DAD98]" />
              <span>Livrables déposés</span>
            </div>
            <p className="text-xl font-bold text-slate-900">
              {project.deliverablesCount ?? 0}{' '}
              <span className="text-xs font-normal text-slate-500">livrable(s)</span>
            </p>
          </div>
        </div>

        {/* Planning & Dates */}
        <div className="space-y-2">
          <h5 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
            Planning prévisionnel
          </h5>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex items-center space-x-3 p-3 rounded-lg border border-[#E2E8F0] bg-slate-50/50">
              <Calendar className="w-4 h-4 text-slate-500" />
              <div>
                <span className="text-[11px] text-slate-500 block">Date de début</span>
                <span className="text-xs font-semibold text-slate-800">
                  {formatDate(project.startDate)}
                </span>
              </div>
            </div>

            <div className="flex items-center space-x-3 p-3 rounded-lg border border-[#E2E8F0] bg-slate-50/50">
              <Clock className="w-4 h-4 text-slate-500" />
              <div>
                <span className="text-[11px] text-slate-500 block">Date de fin prévue</span>
                <span className="text-xs font-semibold text-slate-800">
                  {formatDate(project.endDate)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Membres du projet */}
        {!isMockEnabled() && (
          <div className="space-y-3">
            <h5 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
              Membres du projet ({members.length})
            </h5>
            {canManageMembers && (
              <div className="flex items-center gap-2">
                <div className="flex-1">
                  <Select
                    value={selectedUserId}
                    onChange={(e) => setSelectedUserId(e.target.value)}
                  >
                    <option value="">Ajouter un étudiant ou encadrant...</option>
                    {availableUsers
                      .filter((u) => !members.some((m) => m.userId === u.id))
                      .map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.firstName} {u.lastName} ({u.role})
                        </option>
                      ))}
                  </Select>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  leftIcon={<UserPlus className="w-4 h-4" />}
                  disabled={!selectedUserId}
                  onClick={handleAddMember}
                >
                  Ajouter
                </Button>
              </div>
            )}
            {loadingMembers ? (
              <p className="text-xs text-slate-400">Chargement des membres...</p>
            ) : members.length === 0 ? (
              <p className="text-xs text-slate-400 italic">Aucun membre assigné pour le moment.</p>
            ) : (
              <div className="space-y-1.5">
                {members.map((m) => (
                  <div
                    key={m.userId}
                    className="flex items-center justify-between px-3 py-2 rounded-lg border border-[#E2E8F0] bg-white text-xs"
                  >
                    <div>
                      <span className="font-semibold text-slate-800">
                        {m.firstName} {m.lastName}
                      </span>{' '}
                      <span className="text-slate-400">({m.email})</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" size="sm">
                        {m.role}
                      </Badge>
                      {canManageMembers && (
                        <button
                          type="button"
                          onClick={() => handleRemoveMember(m.userId)}
                          className="text-rose-500 hover:text-rose-700 p-1"
                          aria-label="Retirer le membre"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  )
}

export default ProjectDetailModal

