export function ProgressBar({ done = 0, total = 0 }) {
  if (!total) return null
  const percent = Math.round((done / total) * 100)
  return (
    <div className="mt-1.5 flex items-center gap-2" title={`${done} tâche(s) terminée(s) sur ${total}`}>
      <div
        role="progressbar"
        aria-label="Progression"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-200"
      >
        <div className="h-full rounded-full bg-[#7C3AED]" style={{ width: `${percent}%` }} />
      </div>
      <span className="text-xs text-slate-500">{percent} %</span>
    </div>
  )
}
