import { useCallback, useEffect, useState } from 'react'
import { Button, Badge, useToast } from '../../../components/ui'
import { projectService } from '../projectService'

const STATUS = { PENDING: 'En attente', ACCEPTED: 'Acceptée', REJECTED: 'Refusée' }

export function RequestsPanel({ canDecide, refreshKey, onDecided }) {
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

  return (
    <div className="space-y-2 p-4 rounded-xl border border-[#E2E8F0]">
      <h3 className="text-sm font-bold">{canDecide ? 'Demandes à traiter' : 'Mes demandes'}</h3>
      {requests.map((r) => (
        <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span>
            {canDecide && `${r.studentName} : `}
            {r.kind === 'PROPOSAL' ? 'propose' : 'rejoindre'} « {r.projectTitle} »
          </span>
          {canDecide ? (
            <span className="flex gap-2">
              <Button size="sm" variant="primary" onClick={() => decide(r.id, 'ACCEPTED')}>
                Accepter
              </Button>
              <Button size="sm" variant="outline" onClick={() => decide(r.id, 'REJECTED')}>
                Refuser
              </Button>
            </span>
          ) : (
            <Badge variant="outline">{STATUS[r.status]}</Badge>
          )}
        </div>
      ))}
    </div>
  )
}
