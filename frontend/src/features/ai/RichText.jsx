// Mise en forme simple des réponses : titres, listes et **gras** (sans HTML injecté)
function inline(text) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') ? (
      <strong key={i} className="font-semibold text-[#7C3AED]">
        {part.slice(2, -2)}
      </strong>
    ) : (
      part
    )
  )
}

export function RichText({ text = '' }) {
  return (
    <div className="space-y-1.5">
      {text.split('\n').map((raw, i) => {
        const line = raw.trim()
        if (!line) return null
        const title = line.match(/^#{1,6}\s+(.*)$/)
        if (title) {
          return (
            <p key={i} className="pt-2 text-base font-bold text-[#7C3AED]">
              {title[1].replace(/\*\*/g, '')}
            </p>
          )
        }
        const item = line.match(/^([-*•]|\d+[.)])\s+(.*)$/)
        if (item) {
          return (
            <p key={i} className="flex gap-2 pl-2">
              <span className="font-bold text-[#7C3AED]">{/\d/.test(item[1]) ? item[1] : '•'}</span>
              <span>{inline(item[2])}</span>
            </p>
          )
        }
        return <p key={i}>{inline(line)}</p>
      })}
    </div>
  )
}
