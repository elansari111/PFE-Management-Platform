import { useState, useEffect, useCallback } from 'react'
import {
  Users,
  Calendar,
  Award,
  Plus,
  Trash2,
  CheckCircle2,
  XCircle,
  MapPin,
  Mail,
  FolderGit2,
} from 'lucide-react'
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  Button,
  Badge,
  Modal,
  Input,
  Select,
  Spinner,
  EmptyState,
  ErrorState,
  useToast,
} from '../../components/ui'
import { useAuth } from '../../context/useAuth'
import { projectService } from '../../features/projects'
import { supervisionService } from '../../features/supervision'

const MEETING_TYPE_LABELS = {
  FOLLOW_UP: 'Suivi hebdomadaire',
  REVIEW: 'Revue de jalon',
  JURY_DEFENSE: 'Soutenance / Jury',
}

const MEETING_STATUS_VARIANTS = {
  SCHEDULED: 'primary',
  COMPLETED: 'success',
  CANCELLED: 'danger',
}

const MEETING_STATUS_LABELS = {
  SCHEDULED: 'Planifiée',
  COMPLETED: 'Terminée',
  CANCELLED: 'Annulée',
}

export function SupervisionPage() {
  const { user } = useAuth()
  const toast = useToast()
  const canManage = user?.role === 'ADMIN' || user?.role === 'SUPERVISOR'

  const [activeTab, setActiveTab] = useState('meetings')
  const [supervisors, setSupervisors] = useState([])
  const [meetings, setMeetings] = useState([])
  const [evaluations, setEvaluations] = useState([])
  const [projects, setProjects] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  // Modal Réunion
  const [meetingModalOpen, setMeetingModalOpen] = useState(false)
  const [meetingForm, setMeetingForm] = useState({
    projectId: '',
    title: '',
    meetingType: 'FOLLOW_UP',
    scheduledAt: '',
    location: '',
    notes: '',
  })
  const [submittingMeeting, setSubmittingMeeting] = useState(false)

  // Modal Évaluation
  const [evalModalOpen, setEvalModalOpen] = useState(false)
  const [evalForm, setEvalForm] = useState({
    projectId: '',
    score: '16',
    comments: '',
  })
  const [submittingEval, setSubmittingEval] = useState(false)

  const loadData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [supList, meetList, evalList, projRes] = await Promise.all([
        supervisionService.getSupervisors(),
        supervisionService.getMeetings(),
        supervisionService.getEvaluations(),
        projectService.getAllProjects({ size: 100 }),
      ])
      setSupervisors(supList)
      setMeetings(meetList)
      setEvaluations(evalList)
      setProjects(projRes?.content || [])
    } catch (err) {
      setError(err?.message || 'Impossible de charger les données d’encadrement.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData])

  const handleCreateMeeting = async (e) => {
    e.preventDefault()
    if (!meetingForm.projectId || !meetingForm.title.trim() || !meetingForm.scheduledAt) {
      toast.warning('Veuillez renseigner le projet, le titre et la date.')
      return
    }
    setSubmittingMeeting(true)
    try {
      await supervisionService.createMeeting({
        projectId: Number(meetingForm.projectId),
        title: meetingForm.title.trim(),
        meetingType: meetingForm.meetingType,
        scheduledAt: meetingForm.scheduledAt,
        location: meetingForm.location.trim() || null,
        notes: meetingForm.notes.trim() || null,
      })
      toast.success('Réunion d’encadrement planifiée.')
      setMeetingModalOpen(false)
      setMeetingForm({
        projectId: '',
        title: '',
        meetingType: 'FOLLOW_UP',
        scheduledAt: '',
        location: '',
        notes: '',
      })
      await loadData()
    } catch (err) {
      toast.error(err?.message || 'Erreur lors de la planification.')
    } finally {
      setSubmittingMeeting(false)
    }
  }

  const handleMeetingStatus = async (id, status) => {
    try {
      await supervisionService.updateMeetingStatus(id, status)
      toast.success('Statut de la réunion mis à jour.')
      await loadData()
    } catch (err) {
      toast.error(err?.message || 'Impossible de mettre à jour la réunion.')
    }
  }

  const handleDeleteMeeting = async (id) => {
    try {
      await supervisionService.deleteMeeting(id)
      toast.success('Réunion supprimée.')
      await loadData()
    } catch (err) {
      toast.error(err?.message || 'Impossible de supprimer la réunion.')
    }
  }

  const handleCreateEvaluation = async (e) => {
    e.preventDefault()
    if (!evalForm.projectId) {
      toast.warning('Veuillez sélectionner un projet.')
      return
    }
    setSubmittingEval(true)
    try {
      await supervisionService.createEvaluation({
        projectId: Number(evalForm.projectId),
        score: Number(evalForm.score),
        comments: evalForm.comments.trim() || null,
      })
      toast.success('Évaluation enregistrée.')
      setEvalModalOpen(false)
      setEvalForm({ projectId: '', score: '16', comments: '' })
      await loadData()
    } catch (err) {
      toast.error(err?.message || 'Erreur lors de l’enregistrement.')
    } finally {
      setSubmittingEval(false)
    }
  }

  const formatDateTime = (val) => {
    if (!val) return '—'
    try {
      return new Date(val).toLocaleString('fr-FR', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    } catch {
      return String(val)
    }
  }

  return (
    <div className="space-y-6">
      {/* En-tête */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1E3A8A]">Espace Encadrement PFE</h1>
          <p className="text-sm text-slate-500 mt-1">
            Suivi pédagogique, planification des réunions, soutenances et grilles d’évaluation.
          </p>
        </div>

        {canManage && (
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              leftIcon={<Award className="w-4 h-4" />}
              onClick={() => setEvalModalOpen(true)}
            >
              Noter un projet
            </Button>
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Plus className="w-4 h-4" />}
              onClick={() => setMeetingModalOpen(true)}
            >
              Planifier une réunion
            </Button>
          </div>
        )}
      </div>

      {/* Onglets */}
      <div className="flex flex-wrap gap-2 border-b border-[#E2E8F0] pb-3">
        <Button
          variant={activeTab === 'meetings' ? 'primary' : 'outline'}
          size="sm"
          leftIcon={<Calendar className="w-4 h-4" />}
          onClick={() => setActiveTab('meetings')}
        >
          Réunions & Soutenances ({meetings.length})
        </Button>
        <Button
          variant={activeTab === 'evaluations' ? 'primary' : 'outline'}
          size="sm"
          leftIcon={<Award className="w-4 h-4" />}
          onClick={() => setActiveTab('evaluations')}
        >
          Évaluations ({evaluations.length})
        </Button>
        <Button
          variant={activeTab === 'supervisors' ? 'primary' : 'outline'}
          size="sm"
          leftIcon={<Users className="w-4 h-4" />}
          onClick={() => setActiveTab('supervisors')}
        >
          Annuaire Encadrants ({supervisors.length})
        </Button>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <Spinner size="lg" />
        </div>
      ) : error ? (
        <ErrorState title="Erreur de chargement" message={error} onRetry={loadData} />
      ) : (
        <>
          {/* Onglet Réunions */}
          {activeTab === 'meetings' && (
            <Card>
              <CardHeader>
                <CardTitle>Réunions de suivi et jalons de soutenance</CardTitle>
              </CardHeader>
              <CardContent>
                {meetings.length === 0 ? (
                  <EmptyState
                    icon={Calendar}
                    title="Aucune réunion planifiée"
                    description="Les réunions de suivi et soutenances apparaîtront ici."
                  />
                ) : (
                  <div className="space-y-3">
                    {meetings.map((m) => (
                      <div
                        key={m.id}
                        className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-4 rounded-xl border border-[#E2E8F0] bg-white hover:bg-slate-50/60 transition"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-bold text-[#1E3A8A]">{m.title}</h3>
                            <Badge variant="outline" size="sm">
                              {MEETING_TYPE_LABELS[m.meetingType] || m.meetingType}
                            </Badge>
                            <Badge variant={MEETING_STATUS_VARIANTS[m.status] || 'default'} size="sm">
                              {MEETING_STATUS_LABELS[m.status] || m.status}
                            </Badge>
                          </div>
                          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500">
                            <span className="flex items-center gap-1">
                              <FolderGit2 className="w-3.5 h-3.5" />
                              {m.projectTitle}
                            </span>
                            <span className="flex items-center gap-1">
                              <Calendar className="w-3.5 h-3.5" />
                              {formatDateTime(m.scheduledAt)}
                            </span>
                            {m.location && (
                              <span className="flex items-center gap-1">
                                <MapPin className="w-3.5 h-3.5" />
                                {m.location}
                              </span>
                            )}
                            {m.supervisorName && <span>Encadrant : {m.supervisorName}</span>}
                          </div>
                          {m.notes && <p className="text-xs text-slate-600 pt-1">{m.notes}</p>}
                        </div>

                        {canManage && (
                          <div className="flex items-center gap-2 shrink-0">
                            {m.status === 'SCHEDULED' && (
                              <>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  leftIcon={<CheckCircle2 className="w-4 h-4" />}
                                  onClick={() => handleMeetingStatus(m.id, 'COMPLETED')}
                                >
                                  Terminer
                                </Button>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  leftIcon={<XCircle className="w-4 h-4" />}
                                  onClick={() => handleMeetingStatus(m.id, 'CANCELLED')}
                                >
                                  Annuler
                                </Button>
                              </>
                            )}
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleDeleteMeeting(m.id)}
                              aria-label="Supprimer la réunion"
                            >
                              <Trash2 className="w-4 h-4 text-rose-500" />
                            </Button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* Onglet Évaluations */}
          {activeTab === 'evaluations' && (
            <Card>
              <CardHeader>
                <CardTitle>Fiches d’évaluation PFE</CardTitle>
              </CardHeader>
              <CardContent>
                {evaluations.length === 0 ? (
                  <EmptyState
                    icon={Award}
                    title="Aucune évaluation enregistrée"
                    description="Les notes et appréciations des encadrants apparaîtront ici."
                  />
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {evaluations.map((ev) => (
                      <div
                        key={ev.id}
                        className="p-4 rounded-xl border border-[#E2E8F0] bg-white space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <h3 className="text-sm font-bold text-[#1E3A8A]">{ev.projectTitle}</h3>
                          <Badge variant="success" size="md">
                            {ev.score} / 20
                          </Badge>
                        </div>
                        {ev.comments && (
                          <p className="text-xs text-slate-600 leading-relaxed">{ev.comments}</p>
                        )}
                        <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
                          <span>Évaluateur : {ev.evaluatorName || 'Encadrant'}</span>
                          <span>{formatDateTime(ev.evaluatedAt)}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* Onglet Encadrants */}
          {activeTab === 'supervisors' && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {supervisors.map((sup) => (
                <Card key={sup.id}>
                  <CardContent className="pt-5 space-y-3">
                    <div className="flex items-start justify-between">
                      <div>
                        <h3 className="text-sm font-bold text-[#1E3A8A]">
                          {sup.firstName} {sup.lastName}
                        </h3>
                        <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                          <Mail className="w-3.5 h-3.5" />
                          {sup.email}
                        </p>
                      </div>
                      <Badge variant={sup.role === 'ADMIN' ? 'primary' : 'accent'} size="sm">
                        {sup.role}
                      </Badge>
                    </div>
                    <div className="flex items-center gap-4 pt-2 border-t border-[#E2E8F0] text-xs text-slate-600">
                      <span>{sup.projectsCount} projet(s)</span>
                      <span>{sup.meetingsCount} réunion(s)</span>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </>
      )}

      {/* Modale Planification Réunion */}
      <Modal
        isOpen={meetingModalOpen}
        onClose={() => setMeetingModalOpen(false)}
        title="Planifier une réunion d’encadrement"
        size="md"
      >
        <form onSubmit={handleCreateMeeting} className="space-y-4">
          <Select
            label="Projet PFE"
            value={meetingForm.projectId}
            onChange={(e) => setMeetingForm((f) => ({ ...f, projectId: e.target.value }))}
            required
          >
            <option value="">Sélectionner un projet</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </Select>
          <Input
            label="Titre de la réunion"
            value={meetingForm.title}
            onChange={(e) => setMeetingForm((f) => ({ ...f, title: e.target.value }))}
            placeholder="Ex. : Point avancement Sprint 2"
            required
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label="Type"
              value={meetingForm.meetingType}
              onChange={(e) => setMeetingForm((f) => ({ ...f, meetingType: e.target.value }))}
            >
              <option value="FOLLOW_UP">Suivi hebdomadaire</option>
              <option value="REVIEW">Revue de jalon</option>
              <option value="JURY_DEFENSE">Soutenance / Jury</option>
            </Select>
            <Input
              label="Date et heure"
              type="datetime-local"
              value={meetingForm.scheduledAt}
              onChange={(e) => setMeetingForm((f) => ({ ...f, scheduledAt: e.target.value }))}
              required
            />
          </div>
          <Input
            label="Lieu ou lien visio"
            value={meetingForm.location}
            onChange={(e) => setMeetingForm((f) => ({ ...f, location: e.target.value }))}
            placeholder="Salle B12 ou Google Meet"
          />
          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700">
              Ordre du jour / Notes
            </label>
            <textarea
              className="w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/20"
              value={meetingForm.notes}
              onChange={(e) => setMeetingForm((f) => ({ ...f, notes: e.target.value }))}
              rows={3}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setMeetingModalOpen(false)}>
              Annuler
            </Button>
            <Button type="submit" variant="primary" disabled={submittingMeeting}>
              {submittingMeeting ? 'Enregistrement...' : 'Planifier'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modale Évaluation */}
      <Modal
        isOpen={evalModalOpen}
        onClose={() => setEvalModalOpen(false)}
        title="Nouvelle fiche d’évaluation"
        size="md"
      >
        <form onSubmit={handleCreateEvaluation} className="space-y-4">
          <Select
            label="Projet PFE"
            value={evalForm.projectId}
            onChange={(e) => setEvalForm((f) => ({ ...f, projectId: e.target.value }))}
            required
          >
            <option value="">Sélectionner un projet</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </Select>
          <Input
            label="Note (/20)"
            type="number"
            min="0"
            max="20"
            step="0.5"
            value={evalForm.score}
            onChange={(e) => setEvalForm((f) => ({ ...f, score: e.target.value }))}
            required
          />
          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700">
              Commentaires &amp; appréciation
            </label>
            <textarea
              className="w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/20"
              value={evalForm.comments}
              onChange={(e) => setEvalForm((f) => ({ ...f, comments: e.target.value }))}
              rows={4}
              placeholder="Points forts, axes d’amélioration..."
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setEvalModalOpen(false)}>
              Annuler
            </Button>
            <Button type="submit" variant="primary" disabled={submittingEval}>
              {submittingEval ? 'Enregistrement...' : 'Enregistrer la note'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}

export default SupervisionPage
