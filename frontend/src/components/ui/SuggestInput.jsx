import { useState } from 'react'
import { ChevronDown, X } from 'lucide-react'

// Champ avec liste de suggestions ; une valeur absente de la liste reste possible.
export function SuggestInput({ label, value = '', onChange, suggestions, multiple = false, error, placeholder }) {
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const id = label.toLowerCase().replace(/\s+/g, '-')
  const chosen = multiple ? value.split(',').map((v) => v.trim()).filter(Boolean) : []
  const typed = multiple ? text : value
  const matches = suggestions.filter(
    (s) =>
      !chosen.some((c) => c.toLowerCase() === s.toLowerCase()) &&
      (suggestions.includes(typed) || s.toLowerCase().includes(typed.trim().toLowerCase()))
  )
  const isNew = typed.trim() && !suggestions.some((s) => s.toLowerCase() === typed.trim().toLowerCase())

  function pick(item) {
    const clean = item.replace(/,/g, ' ').trim()
    if (!multiple) {
      onChange(clean)
      setOpen(false)
      return
    }
    if (clean && !chosen.some((c) => c.toLowerCase() === clean.toLowerCase())) {
      onChange([...chosen, clean].join(', '))
    }
    setText('')
  }

  const option = 'block w-full text-left px-3 py-1.5 text-sm text-slate-900 hover:bg-slate-100'

  return (
    <div className="w-full space-y-1.5">
      <label htmlFor={id} className="block text-xs font-semibold text-slate-700 tracking-wide">
        {label}
      </label>
      {chosen.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {chosen.map((c) => (
            <span
              key={c}
              className="inline-flex items-center gap-1 rounded-full border border-[#E2E8F0] bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700"
            >
              {c}
              <button
                type="button"
                aria-label={`Retirer ${c}`}
                onClick={() => onChange(chosen.filter((x) => x !== c).join(', '))}
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="relative">
        <input
          id={id}
          type="text"
          autoComplete="off"
          value={typed}
          placeholder={placeholder}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onBlur={() => {
            setOpen(false)
            if (multiple && text.trim()) pick(text)
          }}
          onChange={(e) => {
            setOpen(true)
            if (multiple) setText(e.target.value)
            else onChange(e.target.value)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              if (typed.trim()) pick(typed)
            }
          }}
          className="block w-full rounded-lg border border-[#E2E8F0] bg-white py-2 pl-3 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/30"
        />
        <ChevronDown className="pointer-events-none absolute right-3 top-2.5 w-4 h-4 text-slate-400" />
      {open && (matches.length > 0 || isNew) && (
        // preventDefault garde le champ actif pendant le clic sur une suggestion
        <div
          className="absolute left-0 right-0 top-full z-20 mt-1 max-h-40 overflow-y-auto rounded-lg border border-[#E2E8F0] bg-white shadow-xs"
          onMouseDown={(e) => e.preventDefault()}
        >
          {matches.map((s) => (
            <button type="button" key={s} className={option} onClick={() => pick(s)}>
              {s}
            </button>
          ))}
          {isNew && (
            <button type="button" className={option} onClick={() => pick(typed)}>
              Ajouter « {typed.trim()} »
            </button>
          )}
        </div>
      )}
      </div>
      {error && <p className="text-xs text-rose-600 font-medium">{error}</p>}
    </div>
  )
}
