import { useCallback, useEffect, useState } from 'react'
import { notificationService, NOTIFICATIONS_CHANGED_EVENT } from './notificationService'

/**
 * Nombre de notifications non lues, rafraîchi toutes les 30 secondes
 * et à chaque modification (lecture, suppression) faite dans l'application.
 */
export function useUnreadCount({ enabled = true, intervalMs = 30000 } = {}) {
  const [count, setCount] = useState(0)

  const refresh = useCallback(async () => {
    try {
      setCount(await notificationService.getUnreadCount())
    } catch {
      // Le compteur est facultatif : on ignore les erreurs réseau
    }
  }, [])

  useEffect(() => {
    if (!enabled) return undefined

    refresh()
    const timer = setInterval(refresh, intervalMs)
    window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, refresh)

    return () => {
      clearInterval(timer)
      window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, refresh)
    }
  }, [enabled, intervalMs, refresh])

  return { count: enabled ? count : 0, refresh }
}

export default useUnreadCount