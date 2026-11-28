import { Settings, Server, LogOut, ExternalLink } from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../../components/ui'
import apiClient from '../../services/apiClient'
import { isMockEnabled } from '../../mocks'
import { useAuth } from '../../context/useAuth'
import { ROLES } from '../../utils/constants'

function ConfigRow({ label, children }) {
  return (
    <div className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between">
      <dt className="text-sm font-medium text-slate-600">{label}</dt>
      <dd className="text-sm text-slate-900 break-all">{children}</dd>
    </div>
  )
}

function getApiOrigin() {
  try {
    return new URL(apiClient.defaults.baseURL).origin
  } catch {
    return ''
  }
}

export function SettingsPage() {
  const auth = useAuth()
  const user = auth?.user
  const apiOrigin = getApiOrigin()
  const isAdmin = user?.role === ROLES.ADMIN

  const tools = [
    { label: 'Documentation de l’API (Swagger)', href: `${apiOrigin}/swagger-ui.html` },
    { label: 'Santé du backend (Actuator)', href: `${apiOrigin}/actuator/health` },
    { label: 'Grafana (dashboards et logs)', href: 'http://localhost:3001' },
    { label: 'Prometheus (métriques et alertes)', href: 'http://localhost:9090' },
  ]

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <div>
        <h1 className="text-2xl font-bold text-[#1E3A8A] tracking-tight flex items-center gap-2">
          <Settings className="h-6 w-6" aria-hidden="true" />
          Paramètres
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Configuration de la plateforme et gestion de votre session.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Server className="h-5 w-5" aria-hidden="true" />
            Configuration
          </CardTitle>
          <CardDescription>Valeurs utilisées par cette instance du frontend (lecture seule).</CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="divide-y divide-[#E2E8F0]">
            <ConfigRow label="URL de l’API backend">{apiClient.defaults.baseURL}</ConfigRow>
            <ConfigRow label="Mode démonstration">
              {isMockEnabled() ? (
                <Badge variant="warning">Activé (données simulées)</Badge>
              ) : (
                <Badge variant="success">Désactivé (API réelle)</Badge>
              )}
            </ConfigRow>
            <ConfigRow label="Environnement">{import.meta.env.MODE}</ConfigRow>
            <ConfigRow label="Compte connecté">{user?.email || '—'}</ConfigRow>
          </dl>
        </CardContent>
      </Card>

      {isAdmin && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ExternalLink className="h-5 w-5" aria-hidden="true" />
              Outils d’administration
            </CardTitle>
            <CardDescription>
              Liens vers la documentation et le monitoring (Grafana et Prometheus sont accessibles en local).
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2">
              {tools.map((tool) => (
                <li key={tool.href}>
                  <a
                    href={tool.href}
                    target="_blank"
                    rel="noreferrer"
                    className="text-sm font-medium text-[#1E3A8A] hover:underline"
                  >
                    {tool.label}
                  </a>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <LogOut className="h-5 w-5" aria-hidden="true" />
            Session
          </CardTitle>
          <CardDescription>Fermez votre session sur cet appareil.</CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="danger" onClick={() => auth?.logout?.()} leftIcon={<LogOut className="h-4 w-4" />}>
            Se déconnecter
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}

export default SettingsPage