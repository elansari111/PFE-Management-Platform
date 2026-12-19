import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import {
  FolderKanban,
  SquareCheck,
  Files,
  Timer,
  Clock,
  Plus,
  RefreshCw,
  Sparkles,
  GraduationCap,
  Headphones,
  Play,
  Pause,
  RotateCcw,
  ChevronRight,
  ListChecks,
} from 'lucide-react'
import Scene from '../../components/Scene'
import { useAuth } from '../../context'
import { useToast, ErrorState, SkeletonCard } from '../../components/ui'
import { projectService } from '../../features/projects'
import { notificationService } from '../../features/notifications'
import { taskService } from '../../features/tasks'
import { deliverableService } from '../../features/deliverables'
import { collectPages } from '../../services/collectPages'
import ProjectDetailModal from '../../features/projects/components/ProjectDetailModal'
import ProjectFormModal from '../../features/projects/components/ProjectFormModal'

function Focus() {
  const [seconds, set] = useState(1500)
  const [end, start] = useState(null)
  useEffect(() => {
    if (!end) return
    const tick = setInterval(() => {
      const left = Math.max(0, Math.ceil((end - Date.now()) / 1000))
      set(left)
      if (!left) start(null)
    }, 250)
    return () => clearInterval(tick)
  }, [end])
  return (
    <section className="focusBox">
      <b>
        <Headphones /> Mode focus
      </b>
      <strong role="timer">
        {[Math.floor(seconds / 60), seconds % 60].map((v) => String(v).padStart(2, '0')).join(':')}
      </strong>
      <div>
        <button disabled={!seconds} onClick={() => start(end ? null : Date.now() + seconds * 1000)}>
          {end ? <Pause /> : <Play />}
          {end ? 'Pause' : 'Démarrer'}
        </button>
        <button
          aria-label="Réinitialiser"
          onClick={() => {
            set(1500)
            start(null)
          }}
        >
          <RotateCcw />
        </button>
      </div>
    </section>
  )
}
const percent = (part, total) => (total ? Math.round((part * 100) / total) + '%' : '0%')
const finished = (t) => t.status === 'DONE'
function Advisor() {
  return (
    <section className="panel advisor">
      <h2>
        <Sparkles />
        AI Encadrant<small>Phase 4 prévue</small>
      </h2>
      <p>L’assistant proposera des conseils adaptés à chaque étape du PFE.</p>
      {['Structurer le mémoire', 'Organiser les étapes du projet', 'Préparer la soutenance'].map(
        (text) => (
          <div key={text}>
            <ListChecks />
            {text}
          </div>
        ),
      )}
      <Link to="/ai-assistant">
        Explorer l’IA <ChevronRight />
      </Link>
    </section>
  )
}
export function DashboardPage() {
  const { user } = useAuth()
  const student = user?.role === 'STUDENT'
  const admin = user?.role === 'ADMIN'
  const manage = admin || user?.role === 'SUPERVISOR'
  const name = [user?.firstName, student && user?.firstName ? null : user?.lastName]
    .filter(Boolean)
    .join(' ')
    .trim()
  const [data, set] = useState(null)
  const [version, bump] = useState(0)
  const [project, select] = useState(null)
  const [create, open] = useState(false)
  const [saving, save] = useState(false)
  const toast = useToast()
  function refresh() {
    set(null)
    bump((n) => n + 1)
  }
  useEffect(() => {
    let active = true
    Promise.all([
      projectService.getDashboardStats(),
      notificationService.list().catch(() => null),
      student ? collectPages((page) => taskService.getTasks({ page, assigneeId: user.id })) : [],
      student ? deliverableService.getDeliverables({ size: 1 }) : null,
    ])
      .then(([stats, alerts, tasks, files]) => {
        if (active) set({ stats, alerts, tasks, files, error: stats.error })
      })
      .catch(() => {
        if (active) set({ error: true })
      })
    return () => {
      active = false
    }
  }, [student, user?.id, version])
  async function submit(form) {
    save(true)
    try {
      const result = await projectService.createProject(form)
      open(false)
      toast.success('Projet créé', result.title)
      refresh()
    } catch (err) {
      toast.error('Erreur', err.message)
    } finally {
      save(false)
    }
  }
  const { stats: s, tasks = [], alerts, files } = data || {}
  const todo = tasks.filter((t) => !finished(t))
  const done = tasks.length - todo.length
  const cards = !s
    ? []
    : student
      ? [
          [FolderKanban, 'Projets', s.total],
          [SquareCheck, 'Tâches terminées', done],
          [Files, 'Livrables', files.totalElements],
          [Timer, 'Progression', percent(done, tasks.length)],
        ]
      : [
          [FolderKanban, 'Total Projets', s.total],
          [Timer, 'Projets En Cours', s.inProgress, percent(s.inProgress, s.total)],
          [
            SquareCheck,
            'Projets Validés / Finis',
            s.approved + s.completed,
            s.completed + ' terminés',
          ],
          [Clock, 'En Attente / Proposés', s.pending + s.proposed, s.pending + ' en attente'],
        ]
  const add = manage && (
    <button className="cta" onClick={() => open(true)}>
      <Plus /> Nouveau projet
    </button>
  )
  return (
    <div className="dash">
      <section className="hero">
        <Scene />
        <div>
          <div className="eyebrow">
            <GraduationCap /> Espace {admin ? 'administrateur' : student ? 'étudiant' : 'encadrant'}
          </div>
          <h1>Bonjour{name ? ', ' + name : ''}</h1>
          <p>
            {student && data && !data.error
              ? todo.length +
                (todo.length === 1 ? ' tâche restante' : ' tâches restantes') +
                ' sur ' +
                tasks.length +
                '.'
              : 'Suivez vos projets, leurs étapes et les livrables.'}
          </p>
          <div className="actions">
            {add}
            {student && (
              <Link className="cta" to="/ai-assistant">
                <Sparkles /> AI Encadrant
              </Link>
            )}
            <button onClick={refresh}>
              <RefreshCw /> Actualiser
            </button>
          </div>
        </div>
        {student && <Focus />}
      </section>
      {!data ? (
        <div role="status">
          Chargement…
          <SkeletonCard />
        </div>
      ) : data.error ? (
        <ErrorState message="Impossible de charger le tableau de bord." onRetry={refresh} />
      ) : (
        <>
          <div className="metrics">
            {cards.map(([Icon, label, value, detail]) => (
              <section className="panel" key={label}>
                <i>
                  <Icon />
                </i>
                <div>
                  {label}
                  <b>
                    {value} <em>{detail}</em>
                  </b>
                </div>
              </section>
            ))}
          </div>
          <div className="columns">
            <section className="panel">
              <h2>
                Projets récents
                <Link to="/projects">
                  Voir tous les projets <ChevronRight />
                </Link>
              </h2>
              {s.recentProjects.length ? (
                s.recentProjects.map((p) => {
                  const mine = tasks.filter((t) => t.projectId === p.id)
                  const progress = percent(mine.filter(finished).length, mine.length)
                  return (
                    <button key={p.id} className="projectRow" onClick={() => select(p)}>
                      <i>
                        <FolderKanban />
                      </i>
                      <div>
                        {p.title}
                        <em>
                          {s.distribution.find((d) => d.status === p.status)?.name || p.status}
                        </em>
                      </div>
                      {mine.length > 0 && (
                        <span title="Avancement de vos tâches">
                          {progress}
                          <progress max="100" value={parseInt(progress)} />
                        </span>
                      )}
                      <ChevronRight />
                    </button>
                  )
                })
              ) : (
                <div className="empty">
                  <i>
                    <FolderKanban />
                  </i>
                  <b>Aucun projet pour le moment</b>
                  <p>Les derniers projets enregistrés apparaîtront ici.</p>
                  {add}
                </div>
              )}
            </section>
            {student ? (
              <section className="panel">
                <h2>
                  À faire <small>{todo.length}</small>
                </h2>
                {todo.slice(0, 3).map((t) => (
                  <Link className="taskRow" key={t.id} to="/tasks">
                    <SquareCheck />
                    <div>
                      {t.title}
                      <em>{t.projectTitle}</em>
                    </div>
                  </Link>
                ))}
                {!todo.length && <p>Aucune tâche assignée à terminer.</p>}
                <Link to="/tasks">
                  Toutes les tâches <ChevronRight />
                </Link>
              </section>
            ) : (
              <Advisor />
            )}
            <section className="panel">
              <h2>Répartition des Projets par Statut</h2>
              {s.distribution.map((d) => (
                <div className="meter" key={d.status}>
                  {d.name}
                  <progress value={d.count} max={s.total || 1} />
                  {d.count}
                </div>
              ))}
            </section>
            <section className="panel">
              <h2>Notifications récentes</h2>
              {!alerts ? (
                <p role="alert">Notifications indisponibles.</p>
              ) : alerts.length ? (
                alerts.slice(0, 5).map((a) => (
                  <Link className="taskRow" key={a.id} to="/notifications">
                    <div>
                      {a.title}
                      <em>{a.message}</em>
                    </div>
                  </Link>
                ))
              ) : (
                <p>Aucune notification.</p>
              )}
              <Link to="/notifications">
                Voir les notifications <ChevronRight />
              </Link>
            </section>
          </div>
        </>
      )}
      <ProjectDetailModal isOpen={!!project} onClose={() => select(null)} project={project} />
      {manage && (
        <ProjectFormModal
          isOpen={create}
          onClose={() => open(false)}
          onSubmit={submit}
          isLoading={saving}
        />
      )}
    </div>
  )
}
export default DashboardPage
