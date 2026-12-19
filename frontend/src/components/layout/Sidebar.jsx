import { useRef, useEffect } from 'react'
import { NavLink, Link, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard,
  FolderKanban,
  SquareCheck,
  Files,
  Users,
  GraduationCap,
  Sparkles,
  Bell,
  Settings,
  PanelLeft,
  LogOut,
  X,
} from 'lucide-react'
import { useAuth } from '../../context'
import { Brand } from '../Brand'

export function Sidebar({ isCollapsed, onToggleCollapse, isMobileOpen, onCloseMobile }) {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const drawer = useRef(null)
  useEffect(() => {
    if (isMobileOpen) drawer.current.showModal()
    else drawer.current.close?.()
  }, [isMobileOpen])
  const groups = [
    [
      'Espace de travail',
      ['dashboard', 'Tableau de bord', LayoutDashboard],
      ['projects', 'Projets', FolderKanban, user?.role !== 'STUDENT' && 'CRUD'],
      ['tasks', 'Tâches', SquareCheck],
      ['deliverables', 'Livrables', Files],
      ...(user?.role === 'ADMIN' ? [['users', 'Utilisateurs', Users, 'ADMIN']] : []),
    ],
    [
      'Accompagnement',
      ['supervision', 'Encadrement', GraduationCap],
      ['ai-assistant', 'AI Encadrant', Sparkles, 'IA'],
    ],
    ['Compte', ['notifications', 'Notifications', Bell], ['settings', 'Paramètres', Settings]],
  ]
  function menu(mobile) {
    return (
      <div className="rail">
        <Brand />
        {mobile && (
          <button className="close" aria-label="Fermer le menu" onClick={onCloseMobile}>
            <X />
          </button>
        )}
        <nav>
          {groups.map(([heading, ...items]) => (
            <section key={heading}>
              <h3>{heading}</h3>
              {items.map(([path, label, Icon, badge]) => (
                <NavLink
                  title={label}
                  aria-label={label}
                  to={'/' + path}
                  key={path}
                  onClick={onCloseMobile}
                >
                  <Icon />
                  <span>{label}</span>
                  {badge && <small>{badge}</small>}
                </NavLink>
              ))}
            </section>
          ))}
        </nav>
        {user?.role !== 'STUDENT' && (
          <section className="promo">
            <b>
              <Sparkles /> AI Encadrant
            </b>
            <p>Conseils méthodologiques pour vos projets.</p>
            <Link to="/ai-assistant" className="cta" onClick={onCloseMobile}>
              Explorer l’IA
            </Link>
          </section>
        )}
        <div className="railEnd">
          {!mobile && (
            <button aria-label={isCollapsed ? 'Développer' : 'Réduire'} onClick={onToggleCollapse}>
              <PanelLeft />
              <span>Réduire</span>
            </button>
          )}
          <button
            aria-label="Se déconnecter"
            title="Se déconnecter"
            onClick={() => {
              navigate('/login', { replace: true, flushSync: true })
              logout()
            }}
          >
            <LogOut />
            <span>{mobile ? 'Se déconnecter' : ''}</span>
          </button>
        </div>
      </div>
    )
  }
  return (
    <>
      <aside className={isCollapsed ? 'compact' : ''}>{menu(false)}</aside>
      <dialog
        ref={drawer}
        onClose={onCloseMobile}
        onClick={(e) => {
          if (e.target === drawer.current) drawer.current.close()
        }}
      >
        {isMobileOpen && menu(true)}
      </dialog>
    </>
  )
}
export default Sidebar
