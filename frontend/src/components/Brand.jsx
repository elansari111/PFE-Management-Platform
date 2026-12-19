import { Layers, Sun, Moon } from 'lucide-react'
import { useState } from 'react'
export function Brand() {
  return (
    <div className="brand">
      <i>
        <Layers size={22} />
      </i>
      <span>PFE Platform</span>
    </div>
  )
}
export function Theme() {
  const [light, set] = useState(document.documentElement.dataset.theme === 'light')
  return (
    <button
      type="button"
      className="icon theme"
      aria-label={light ? 'Mode sombre' : 'Mode clair'}
      onClick={() => {
        const theme = light ? 'dark' : 'light'
        document.documentElement.dataset.theme = theme
        localStorage.setItem('pfe-theme', theme)
        set(!light)
      }}
    >
      {light ? <Moon /> : <Sun />}
    </button>
  )
}
