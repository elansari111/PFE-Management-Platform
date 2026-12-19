import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Bell, Menu, Search, ChevronRight } from 'lucide-react'
import { Theme } from '../Brand'
import { useAuth } from '../../context'
import { useUnreadCount } from '../../features/notifications'
import { isMockEnabled } from '../../mocks'
const titles = {
  dashboard: 'Tableau de bord',
  projects: 'Projets',
  tasks: 'Tâches',
  deliverables: 'Livrables',
  users: 'Utilisateurs',
  supervision: 'Encadrement',
  'ai-assistant': 'AI Encadrant',
  notifications: 'Notifications',
  settings: 'Paramètres',
  profile: 'Profil',
}
export function Navbar({ onOpenMobile }) {
  const { user } = useAuth()
  const { count } = useUnreadCount({ enabled: !isMockEnabled() })
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [open, set] = useState(false)
  const [query, search] = useState('')
  const names = [user?.firstName, user?.lastName].filter(Boolean)
  function go(path) {
    navigate('/' + path + '?q=' + encodeURIComponent(query.trim()))
    set(false)
  }
  return (
    <header className="top">
      <button className="mobile" aria-label="Ouvrir le menu" onClick={onOpenMobile}>
        <Menu />
      </button>
      <Link className="crumb" to="/">
        Accueil <ChevronRight />
      </Link>
      <strong>{titles[pathname.slice(1)] || 'Page inconnue'}</strong>
      <div
        className="lookup"
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) set(false)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') set(false)
        }}
      >
        <button aria-label="Rechercher" onClick={() => set(!open)}>
          <Search />
        </button>
        <input
          placeholder="Rechercher projets, livrables…"
          aria-label="Recherche globale"
          value={query}
          onFocus={() => set(true)}
          onChange={(e) => {
            search(e.target.value)
            set(true)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') go('projects')
          }}
        />
        {open && (
          <div className="choices">
            <input
              aria-label="Recherche mobile"
              placeholder="Rechercher…"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            <button onClick={() => go('projects')}>Dans les projets</button>
            <button onClick={() => go('deliverables')}>Dans les livrables</button>
          </div>
        )}
      </div>
      <Theme />
      <Link
        className="icon"
        aria-label={'Notifications, ' + count + ' non lues'}
        to="/notifications"
      >
        <Bell />
        {count > 0 && <small>{count}</small>}
      </Link>
      <Link className="identity" to="/profile" aria-label="Mon profil">
        <b>
          {names
            .map((n) => n[0])
            .join('')
            .toUpperCase() || '?'}
        </b>
        <span>
          {names.join(' ')}
          <em>{user?.role}</em>
        </span>
      </Link>
    </header>
  )
}
export default Navbar
