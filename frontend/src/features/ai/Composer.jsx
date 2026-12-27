import { useEffect, useRef, useState } from 'react'
import { ArrowUp, FileText, Folder, Mic, Paperclip, Square, X } from 'lucide-react'
import { useToast } from '../../components/ui'
import { aiService } from './aiService'

const MAX_SIZE = 3 * 1024 * 1024
const MAX_RECORD_MS = 90000

export function Composer({ input, setInput, sending, attachment, setAttachment, projectTitle, onSend }) {
  const toast = useToast()
  const fileRef = useRef(null)
  const recorderRef = useRef(null)
  const [recording, setRecording] = useState(false)
  const [busy, setBusy] = useState('')

  // Coupe le micro si l'on quitte la page pendant l'enregistrement
  useEffect(
    () => () => {
      const recorder = recorderRef.current
      if (recorder?.state === 'recording') {
        recorder.onstop = null
        recorder.stop()
        recorder.stream.getTracks().forEach((t) => t.stop())
      }
    },
    []
  )

  async function attach(file) {
    if (!file || busy) return
    if (file.size > MAX_SIZE) return toast.error('Fichier trop volumineux (3 Mo maximum).')
    setBusy('Lecture du fichier…')
    try {
      setAttachment(await aiService.uploadFile('/ai/attachment', file))
    } catch (err) {
      toast.error(err?.message || 'Fichier impossible à lire.')
    } finally {
      setBusy('')
    }
  }

  async function toggleRecording() {
    if (recording) return recorderRef.current?.stop()
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      return toast.error('Ce navigateur ne permet pas l’enregistrement.')
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const recorder = new MediaRecorder(stream)
      const chunks = []
      const timer = setTimeout(() => recorder.state === 'recording' && recorder.stop(), MAX_RECORD_MS)
      recorder.ondataavailable = (e) => chunks.push(e.data)
      recorder.onstop = async () => {
        clearTimeout(timer)
        stream.getTracks().forEach((t) => t.stop())
        setRecording(false)
        setBusy('Transcription…')
        try {
          const blob = new Blob(chunks, { type: recorder.mimeType })
          const { text } = await aiService.uploadFile('/ai/transcribe', blob, 'vocal')
          if (text) setInput((current) => `${current} ${text}`.trim())
          else toast.error('Aucune parole détectée.')
        } catch (err) {
          toast.error(err?.message || 'Transcription impossible.')
        } finally {
          setBusy('')
        }
      }
      recorderRef.current = recorder
      recorder.start()
      setRecording(true)
    } catch {
      toast.error('Micro refusé. Autorisez-le dans le navigateur.')
    }
  }

  const blocked = sending || Boolean(busy) || recording

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (!blocked) onSend()
      }}
      className="mt-4 rounded-[20px] border border-[#E9E3FF] bg-white px-4 pt-3 pb-2.5 shadow-sm focus-within:border-[#C4B5FD] transition"
    >
      {attachment && (
        <span className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-[#E9E3FF] px-3 py-1 text-xs text-slate-700">
          <FileText className="w-3.5 h-3.5" />
          {attachment.name}
          <button type="button" aria-label="Retirer la pièce jointe" onClick={() => setAttachment(null)}>
            <X className="w-3.5 h-3.5" />
          </button>
        </span>
      )}
      <textarea
        rows={2}
        value={input}
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            if (!blocked) onSend()
          }
        }}
        onPaste={(e) => {
          // Permet de coller une capture d'écran avec Ctrl+V
          const image = [...(e.clipboardData?.files || [])].find((f) => f.type.startsWith('image/'))
          if (image) {
            e.preventDefault()
            attach(image)
          }
        }}
        placeholder="Écris ton message…"
        disabled={sending}
        className="w-full resize-none bg-transparent text-[15px] text-[#1E293B] placeholder:text-slate-400 focus:outline-none"
      />
      <div className="flex items-center justify-between pt-1">
        <div className="flex items-center gap-3 text-slate-500">
          <input
            ref={fileRef}
            type="file"
            hidden
            accept="application/pdf,image/png,image/jpeg,image/webp"
            onChange={(e) => {
              attach(e.target.files?.[0])
              e.target.value = ''
            }}
          />
          <button type="button" aria-label="Joindre un fichier" disabled={blocked} onClick={() => fileRef.current?.click()}>
            <Paperclip className="w-4 h-4 hover:text-slate-700" />
          </button>
          <span className="h-4 w-px bg-slate-200" />
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1E293B]">
            <Folder className="w-4 h-4 text-slate-500" />
            <span className="truncate max-w-[180px]">{projectTitle}</span>
          </div>
          {(busy || recording) && (
            <span role="status" className="text-xs text-[#7C3AED]">
              {recording ? 'Enregistrement… cliquez sur le carré pour arrêter' : busy}
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            aria-label={recording ? 'Arrêter l’enregistrement' : 'Message vocal'}
            disabled={sending || Boolean(busy)}
            onClick={toggleRecording}
          >
            {recording ? (
              <Square className="w-4 h-4 text-rose-600" />
            ) : (
              <Mic className="w-4 h-4 text-slate-500 hover:text-slate-700" />
            )}
          </button>
          <button
            type="submit"
            disabled={blocked || (!input.trim() && !attachment)}
            aria-label="Envoyer"
            className="w-9 h-9 rounded-full bg-[#5B21B6] hover:bg-[#4C1D95] disabled:opacity-40 text-white flex items-center justify-center transition"
          >
            <ArrowUp className="w-4 h-4" />
          </button>
        </div>
      </div>
    </form>
  )
}
