import { useCallback, useEffect, useState } from 'react'
import { Bell, CheckCheck, CheckSquare, FileText, Info, Trash2, UserPlus } from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  ErrorState,
  Spinner,
  useToast,
} from '../../components/ui'
import { notificationService, notifyNotificationsChanged } from '../../features/notifications'

const TYPE_CONFIG = {
  TASK_ASSIGNED: { label: 'Tâche', icon: CheckSquare, variant: 'primary' },
  DELIVERABLE_REVIEWED: { label: 'Livrable', icon: FileText, variant: 'accent' },
  PROJECT_MEMBER_ADDED: { label: 'Projet', icon: UserPlus, variant: 'success' },
  PROJECT_STATUS_CHANGED: { label: 'Statut', icon: CheckSquare, variant: 'primary' },
  DEADLINE_SOON: { label: 'Deadline', icon: CheckSquare, variant: 'warning' },
  PROJECT_REQUEST: { label: 'Demande', icon: UserPlus, variant: 'warning' },
  PROJECT_REQUEST_DECIDED: { label: 'Demande', icon: UserPlus, variant: 'success' },
  SYSTEM: { label: 'Système', icon: Info, variant: 'default' },
}

function formatDateTime(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })
}

export function NotificationsPage() {
  const toast = useToast()
  const [filter, setFilter] = useState('all')
  const [notifications, setNotifications] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState(null)

  const load = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    try {
      const data = await notificationService.list({ unreadOnly: filter === 'unread' })
      setNotifications(Array.isArray(data) ? data : [])
    } catch (err) {
      setError(err.message || 'Impossible de charger les notifications.')
    } finally {
      setIsLoading(false)
    }
  }, [filter])

  useEffect(() => {
    load()
  }, [load])

  const unreadCount = notifications.filter((item) => !item.read).length

  const handleMarkAsRead = async (id) => {
    try {
      await notificationService.markAsRead(id)
      setNotifications((current) =>
        filter === 'unread'
          ? current.filter((item) => item.id !== id)
          : current.map((item) => (item.id === id ? { ...item, read: true } : item))
      )
      notifyNotificationsChanged()
    } catch (err) {
      toast.error('Action impossible', err.message || "L'opération a échoué.")
    }
  }

  const handleMarkAllAsRead = async () => {
    try {
      await notificationService.markAllAsRead()
      setNotifications((current) =>
        filter === 'unread' ? [] : current.map((item) => ({ ...item, read: true }))
      )
      notifyNotificationsChanged()
      toast.success('Notifications lues', 'Toutes vos notifications sont marquées comme lues.')
    } catch (err) {
      toast.error('Action impossible', err.message || "L'opération a échoué.")
    }
  }

  const handleDelete = async (id) => {
    try {
      await notificationService.remove(id)
      setNotifications((current) => current.filter((item) => item.id !== id))
      notifyNotificationsChanged()
    } catch (err) {
      toast.error('Suppression impossible', err.message || "L'opération a échoué.")
    }
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[#1E3A8A] tracking-tight flex items-center gap-2">
            <Bell className="h-6 w-6" aria-hidden="true" />
            Centre de notifications
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Tâches assignées, livrables validés ou refusés, ajouts à un projet.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={handleMarkAllAsRead}
          disabled={unreadCount === 0}
          leftIcon={<CheckCheck className="h-4 w-4" />}
        >
          Tout marquer comme lu
        </Button>
      </div>

      <div className="flex gap-2" role="tablist" aria-label="Filtre des notifications">
        <Button
          size="sm"
          variant={filter === 'all' ? 'primary' : 'outline'}
          onClick={() => setFilter('all')}
          role="tab"
          aria-selected={filter === 'all'}
        >
          Toutes
        </Button>
        <Button
          size="sm"
          variant={filter === 'unread' ? 'primary' : 'outline'}
          onClick={() => setFilter('unread')}
          role="tab"
          aria-selected={filter === 'unread'}
        >
          Non lues
        </Button>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12">
          <Spinner size="lg" />
        </div>
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : notifications.length === 0 ? (
        <EmptyState
          icon={Bell}
          title="Aucune notification"
          description={
            filter === 'unread'
              ? 'Vous avez lu toutes vos notifications.'
              : 'Vous n’avez pas encore reçu de notification.'
          }
        />
      ) : (
        <div className="space-y-3">
          {notifications.map((item) => {
            const config = TYPE_CONFIG[item.type] || TYPE_CONFIG.SYSTEM
            const Icon = config.icon
            return (
              <Card
                key={item.id}
                className={item.read ? 'opacity-80' : 'border-l-4 border-l-[#0DAD98]'}
              >
                <CardContent className="flex items-start gap-4 py-4">
                  <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-bold text-slate-900">{item.title}</p>
                      <Badge variant={config.variant} size="sm">
                        {config.label}
                      </Badge>
                      {!item.read && (
                        <Badge variant="danger" size="sm">
                          Nouveau
                        </Badge>
                      )}
                    </div>
                    <p className="mt-1 text-sm text-slate-600">{item.message}</p>
                    <p className="mt-1 text-xs text-slate-400">{formatDateTime(item.createdAt)}</p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    {!item.read && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleMarkAsRead(item.id)}
                        aria-label={`Marquer « ${item.title} » comme lue`}
                        leftIcon={<CheckCheck className="h-4 w-4" />}
                      >
                        Lue
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => handleDelete(item.id)}
                      aria-label={`Supprimer « ${item.title} »`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}

export default NotificationsPage