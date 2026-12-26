import { useCallback, useEffect, useState } from 'react'
import { FilePlus2, RotateCcw, UserPlus } from 'lucide-react'
import { Button, Badge, Card, useToast } from '../../../components/ui'
import { projectService } from '../projectService'

const STATUS = {
  PENDING: { label: 'En attente', variant: 'warning' },
  ACCEPTED: { label: 'Acceptée', variant: 'success' },
  REJECTED: { label: 'Refusée', variant: 'danger' },
}

export function RequestsPanel({ canDecide, refreshKey, onDecided, onResubmit }) {
  const toast = useToast()
  const [requests, setRequests] = useState([])

  const load = useCallback(() => {
    Promise.resolve(projectService.getRequests())
      .then((list) => setRequests(Array.isArray(list) ? list : []))
      .catch(() => setRequests([]))
  }, [])

  useEffect(() => {
    load()
  }, [load, refreshKey])

  async function decide(id, decision) {
    try {
      await projectService.decideRequest(id, decision)
      toast.success('Décision enregistrée.')
      onDecided?.()
    } catch (err) {
      toast.error(err?.message || 'Action impossible.')
    }
    load()
  }

  if (requests.length === 0) return null

  // Redemande possible seulement sans demande en attente ou acceptée,
  // et sur la plus récente demande de chaque projet (la liste est triée de la plus récente à la plus ancienne)
  const blocked = requests.some((r) => r.status !== 'REJECTED')
  const canRetry = (r) =>
    !canDecide && !blocked && requests.find((x) => x.projectId === r.projectId)?.id === r.id

  return (
    <Card className="p-4 space-y-3">
      <h3 className="text-sm font-bold text-slate-900">
        {canDecide ? 'Demandes à traiter' : 'Mes demandes'} ({requests.length})
      </h3>
      <div className="grid gap-3 md:grid-cols-2">
        {requests.map((r) => {
          const proposal = r.kind === 'PROPOSAL'
          const Icon = proposal ? FilePlus2 : UserPlus
          return (
            <div key={r.id} className="flex flex-col gap-3 rounded-xl border border-[#E2E8F0] bg-white p-4">
              <div className="flex items-start gap-3">
                <span className="rounded-lg bg-slate-100 p-2 text-[#1E3A8A]">
                  <Icon className="w-4 h-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-slate-900">{r.projectTitle}</p>
                  <p className="text-xs text-slate-500">
                    {proposal ? 'Proposition de projet' : 'Demande d’adhésion'}
                    {canDecide && ` · ${r.studentName}`}
                  </p>
                </div>
                <Badge variant={STATUS[r.status].variant} dot>
                  {STATUS[r.status].label}
                </Badge>
              </div>
              {canDecide && (
                <div className="flex justify-end gap-2">
                  <Button size="sm" variant="outline" onClick={() => decide(r.id, 'REJECTED')}>
                    Refuser
                  </Button>
                  <Button size="sm" variant="primary" onClick={() => decide(r.id, 'ACCEPTED')}>
                    Accepter
                  </Button>
                </div>
              )}
              {canRetry(r) && (
                <div className="flex justify-end">
                  <Button
                    size="sm"
                    variant="outline"
                    leftIcon={<RotateCcw className="w-3.5 h-3.5" />}
                    onClick={async () => {
                      await onResubmit(r)
                      load()
                    }}
                  >
                    {proposal ? 'Modifier et redemander' : 'Redemander'}
                  </Button>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </Card>
  )
}
