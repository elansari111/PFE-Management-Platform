import { useState, useEffect, useCallback } from 'react'
import {
  Sparkles,
  Copy,
  ThumbsUp,
  ThumbsDown,
  RotateCcw,
  ArrowUpRight,
  Paperclip,
  Folder,
  ChevronDown,
  Mic,
  ArrowUp,
  CheckCircle2,
  Clock,
  Calendar,
} from 'lucide-react'
import { Spinner, useToast } from '../../components/ui'
import { useAuth } from '../../context/useAuth'
import { projectService } from '../../features/projects'
import { aiService } from '../../features/ai'
import { RichText } from '../../features/ai/RichText'

const FOLLOW_UP_CHIPS = [
  'Générer les cas de test',
  'Planifier la semaine',
]

const WELCOME = {
  id: 'welcome',
  role: 'assistant',
  time: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
  content:
    'Bonjour ! Je suis votre AI Encadrant. Posez-moi une question sur votre projet, vos tâches, vos livrables ou votre soutenance.',
  source: 'system',
}

export function AIAssistantPage() {
  const { user } = useAuth()
  const toast = useToast()

  const [selectedProjectId, setSelectedProjectId] = useState('')
  const [projectTitle, setProjectTitle] = useState('Mon projet')
  const [aiStatus, setAiStatus] = useState(null)
  const [messages, setMessages] = useState([WELCOME])
  const [projects, setProjects] = useState([])
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [pendingAction, setPendingAction] = useState(null)
  const [confirmingAction, setConfirmingAction] = useState(false)

  const userInitial = (user?.firstName?.[0] || user?.email?.[0] || 'Y').toUpperCase()

  const loadInit = useCallback(async () => {
    try {
      const [projRes, statusRes] = await Promise.all([
        projectService.getProjects({ size: 100 }),
        aiService.getStatus().catch(() => null),
      ])
      const list = projRes?.content || []
      setProjects(list)
      if (list.length > 0) {
        setSelectedProjectId(String(list[0].id))
        setProjectTitle(list[0].title || 'Mon projet')
      }
      setAiStatus(statusRes)
    } catch {
      // Ignore initial load error
    }
  }, [])

  useEffect(() => {
    loadInit()
  }, [loadInit])

  // Recharge la conversation enregistrée du projet choisi
  useEffect(() => {
    let current = true
    Promise.resolve(aiService.getHistory?.(selectedProjectId))
      .then((history) => {
        if (!current || !Array.isArray(history)) return
        setMessages([
          WELCOME,
          ...history.map((m) => ({
            id: `h-${m.id}`,
            role: m.role,
            content: m.content,
            time: new Date(m.createdAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }),
          })),
        ])
      })
      .catch(() => {})
    return () => {
      current = false
    }
  }, [selectedProjectId])

  const changeProject = (id) => {
    setSelectedProjectId(id)
    setProjectTitle(projects.find((p) => String(p.id) === id)?.title || 'Mon projet')
    setMessages([WELCOME])
    setPendingAction(null)
  }

  const clearHistory = async () => {
    try {
      await aiService.clearHistory(selectedProjectId)
      setMessages([WELCOME])
      setPendingAction(null)
    } catch {
      toast.error('Impossible d’effacer la conversation.')
    }
  }

  const sendMessage = async (text, mode = 'chat') => {
    const trimmed = text.trim()
    if (!trimmed || sending) return

    const userMsg = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
    }
    setMessages((prev) => [...prev, userMsg])
    if (mode === 'chat') setInput('')
    setSending(true)
    setPendingAction(null)

    try {
      const res = await aiService.chat({
        projectId: selectedProjectId || null,
        mode,
        message: trimmed,
        history: messages
          .filter((m) => m.id !== 'welcome')
          .slice(-8)
          .map((m) => ({ role: m.role, content: m.content.slice(0, 6000) })),
      })

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          time: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
          content: res.reply,
          source: res.source,
          suggestions: res.suggestions,
        },
      ])

      if (res.suggestedAction) {
        setPendingAction(res.suggestedAction)
      }
    } catch (err) {
      toast.error(err?.message || 'Erreur lors de l’appel à l’assistant IA.')
    } finally {
      setSending(false)
    }
  }

  const handleConfirmAction = async () => {
    if (!pendingAction) return
    setConfirmingAction(true)
    try {
      await aiService.confirmAction(pendingAction)
      toast.success('Action exécutée : tâche créée dans le projet.')
      setPendingAction(null)
    } catch (err) {
      toast.error(err?.message || 'Action refusée ou impossible.')
    } finally {
      setConfirmingAction(false)
    }
  }

  const handleCopy = (text) => {
    if (navigator?.clipboard) {
      navigator.clipboard.writeText(text).catch(() => {})
      toast.success('Réponse copiée.')
    }
  }

  const handleRegenerate = () => {
    const lastUser = [...messages].reverse().find((m) => m.role === 'user')
    if (lastUser) {
      sendMessage(lastUser.content, 'chat')
    }
  }

  return (
    <div className="bg-white rounded-2xl border border-[#EFEAFF] shadow-xs flex flex-col min-h-[calc(100vh-8rem)] px-6 sm:px-10 py-6 justify-between">
      {/* Statut discret en haut */}
      {aiStatus && (
        <div className="flex justify-end mb-2">
          <span className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-[#F5F3FF] text-[#6D28D9]">
            {aiStatus.configured
              ? `LLM actif : ${aiStatus.provider} (${aiStatus.model})`
              : 'Mode local (sans clé API)'}
          </span>
        </div>
      )}

      {/* Choix du projet et effacement de la conversation */}
      {projects.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <select
            aria-label="Projet"
            value={selectedProjectId}
            disabled={sending}
            onChange={(e) => changeProject(e.target.value)}
            className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-slate-900 max-w-full"
          >
            {projects.map((p) => (
              <option key={p.id} value={String(p.id)}>
                {p.title}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={sending}
            onClick={clearHistory}
            className="rounded-lg border border-[#E2E8F0] px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            Effacer la conversation
          </button>
        </div>
      )}

      {/* Fil de discussion */}
      <div className="flex-1 space-y-6 overflow-y-auto pr-1 py-2">
        {messages.map((m) =>
          m.role === 'user' ? (
            <div key={m.id} className="flex items-center justify-end gap-2.5">
              <div className="bg-[#EFEAFF] text-[#1E1B4B] text-[15px] leading-relaxed px-4 py-2.5 rounded-2xl max-w-[75%]">
                {m.content}
              </div>
              <div className="w-8 h-8 rounded-full bg-[#E9E3FF] text-[#4C1D95] text-xs font-semibold flex items-center justify-center shrink-0">
                {userInitial}
              </div>
            </div>
          ) : (
            <div key={m.id} className="flex items-start gap-3.5 max-w-[88%]">
              <div className="w-[34px] h-[34px] rounded-xl bg-gradient-to-br from-[#7C3AED] to-[#5B21B6] flex items-center justify-center shrink-0 shadow-xs">
                <Sparkles className="w-4 h-4 text-white" />
              </div>
              <div className="space-y-2.5 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-[#1E293B]">AI Encadrant</span>
                  {m.time && <span className="text-xs text-slate-400">{m.time}</span>}
                </div>
                <div className="text-[15px] text-[#1E293B] leading-relaxed">
                  <RichText
                    text={
                      m.id === 'welcome' && user?.firstName
                        ? m.content.replace('Bonjour !', `Bonjour ${user.firstName} !`)
                        : m.content
                    }
                  />
                </div>

                {/* Actions sous la réponse */}
                {m.id !== 'welcome' && (
                  <div className="space-y-2.5 pt-1">
                    <div className="flex items-center gap-3 text-slate-400">
                      <button
                        type="button"
                        onClick={() => handleCopy(m.content)}
                        className="hover:text-slate-600 transition"
                        aria-label="Copier"
                      >
                        <Copy className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => toast.success('Merci pour votre retour.')}
                        className="hover:text-slate-600 transition"
                        aria-label="Utile"
                      >
                        <ThumbsUp className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => toast.info('Retour enregistré.')}
                        className="hover:text-slate-600 transition"
                        aria-label="À améliorer"
                      >
                        <ThumbsDown className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={handleRegenerate}
                        className="hover:text-slate-600 transition"
                        aria-label="Régénérer"
                      >
                        <RotateCcw className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {(m.suggestions?.length ? m.suggestions : FOLLOW_UP_CHIPS).map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          disabled={sending}
                          onClick={() => sendMessage(chip, 'chat')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E2E8F0] text-xs font-medium text-[#1E293B] hover:bg-[#F8F7FF] hover:border-[#DDD6FE] transition"
                        >
                          <ArrowUpRight className="w-3.5 h-3.5 text-[#7C3AED]" />
                          {chip}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )
        )}

        {sending && (
          <div className="flex items-center gap-2 text-xs text-slate-400 pl-12">
            <Spinner size="sm" />
            <span>AI Encadrant réfléchit...</span>
          </div>
        )}

        {/* Proposition d'action nécessitant confirmation */}
        {pendingAction && (
          <div className="ml-12 flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-[#F5F3FF] border border-[#DDD6FE]">
            <div className="text-xs text-[#4C1D95]">
              <strong>Action proposée :</strong> {pendingAction.label} («{' '}
              {pendingAction.payload.title} »)
              {pendingAction.payload.dueDate && `, échéance ${pendingAction.payload.dueDate}`}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setPendingAction(null)}
                className="px-3 py-1.5 rounded-lg border border-[#DDD6FE] text-xs font-medium text-[#4C1D95] hover:bg-white"
              >
                Ignorer
              </button>
              <button
                type="button"
                disabled={confirmingAction}
                onClick={handleConfirmAction}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#6D28D9] text-white text-xs font-medium hover:bg-[#5B21B6]"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {confirmingAction ? 'Exécution...' : 'Confirmer'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Composer en bas */}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          sendMessage(input, 'chat')
        }}
        className="mt-4 rounded-[20px] border border-[#E9E3FF] bg-white px-4 pt-3 pb-2.5 shadow-sm focus-within:border-[#C4B5FD] transition"
      >
        <textarea
          rows={2}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              sendMessage(input, 'chat')
            }
          }}
          placeholder="Écris ton message…"
          disabled={sending}
          className="w-full resize-none bg-transparent text-[15px] text-[#1E293B] placeholder:text-slate-400 focus:outline-none"
        />
        <div className="flex items-center justify-between pt-1">
          <div className="flex items-center gap-3 text-slate-500">
            <Paperclip className="w-4 h-4 cursor-pointer hover:text-slate-700" />
            <span className="h-4 w-px bg-slate-200" />
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1E293B]">
              <Folder className="w-4 h-4 text-slate-500" />
              <span className="truncate max-w-[180px]">{projectTitle}</span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Mic className="w-4 h-4 text-slate-500 cursor-pointer hover:text-slate-700" />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              aria-label="Envoyer"
              className="w-9 h-9 rounded-full bg-[#5B21B6] hover:bg-[#4C1D95] disabled:opacity-40 text-white flex items-center justify-center transition"
            >
              <ArrowUp className="w-4 h-4" />
            </button>
          </div>
        </div>
      </form>
    </div>
  )
}

export default AIAssistantPage
