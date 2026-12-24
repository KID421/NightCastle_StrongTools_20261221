import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Cookie, Hand, Maximize2, Music, Pencil, SendHorizontal, X } from 'lucide-react'
import AnswerText from '../../pages/assistant/AnswerText'
import { askAssistant, currentConversation, MAX_QUESTION, type AiQuestion, type AiUsage } from '../../lib/assistant'
import { cleanPetName, MAX_PET_NAME, setPetPrefs, usePetPrefs } from '../../lib/pet'
import { supabase } from '../../lib/supabase'
import type { PetAct } from './engine'

type Turn = Pick<AiQuestion, 'id' | 'question' | 'answer' | 'sources'>

const PANEL_W = 340
const acts: { act: PetAct; label: string; icon: typeof Hand }[] = [
  { act: 'pat', label: '摸摸', icon: Hand },
  { act: 'feed', label: '餵點心', icon: Cookie },
  { act: 'dance', label: '跳舞', icon: Music },
]

/** 寵物的聊天視窗：和「工具人 AI」同一段對話、同樣的提問次數 */
export default function PetChat({
  open,
  anchor,
  onAct,
  onClose,
  onThinking,
  onAnswer,
}: {
  open: boolean
  /** 寵物中央的 x，視窗會對齊牠 */
  anchor: number
  onAct: (a: PetAct) => void
  onClose: () => void
  onThinking: (thinking: boolean) => void
  onAnswer: (text: string) => void
}) {
  const { name } = usePetPrefs()
  const [conversation] = useState(currentConversation)
  const [list, setList] = useState<Turn[]>([])
  const [usage, setUsage] = useState<AiUsage | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [blocked, setBlocked] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [asking, setAsking] = useState<string | null>(null)
  const [renaming, setRenaming] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  const log = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)

  const loadUsage = useCallback(async () => {
    const { data, error } = await supabase.rpc('ai_status')
    if (error) setBlocked('我還不會聊天，等管理員啟用工具人 AI。現在可以先摸摸我')
    else setUsage(data as AiUsage)
  }, [])

  useEffect(() => {
    void supabase
      .from('ai_questions')
      .select('id, question, answer, sources')
      .eq('conversation', conversation)
      .in('status', ['answered', 'unanswered'])
      .order('created_at', { ascending: false })
      .limit(10)
      .then(({ data }) => setList((l) => [...((data as Turn[] | null) ?? []).reverse().filter((d) => !l.some((x) => x.id === d.id)), ...l]))
    void Promise.resolve().then(loadUsage)
  }, [conversation, loadUsage])

  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight })
  }, [list, asking, open, error])

  // 手機不自動聚焦，免得一點寵物就跳出鍵盤
  useEffect(() => {
    if (open && window.matchMedia('(hover: hover)').matches) input.current?.focus({ preventScroll: true })
  }, [open])
  const closeRef = useRef(onClose)
  useEffect(() => {
    closeRef.current = onClose
  })
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !e.isComposing && closeRef.current()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  // 手機鍵盤會蓋住固定在底部的東西，把視窗往上推
  useEffect(() => {
    const vv = window.visualViewport
    if (!open || !vv) return
    const fit = () => {
      const covered = window.innerHeight - vv.height - vv.offsetTop
      panel.current?.style.setProperty('--room', `${Math.round(vv.height)}px`)
      panel.current?.style.setProperty('--keyboard', `${Math.round(Math.max(0, covered))}px`)
      panel.current?.classList.toggle('typing', covered > 120)
    }
    fit()
    vv.addEventListener('resize', fit)
    vv.addEventListener('scroll', fit)
    return () => {
      vv.removeEventListener('resize', fit)
      vv.removeEventListener('scroll', fit)
    }
  }, [open])

  const left = !usage || usage.limit === null ? null : Math.max(0, usage.limit - usage.used)
  const off = blocked ?? (usage && !usage.enabled ? '工具人 AI 目前暫停使用，先陪我玩吧' : left === 0 ? '今天聊天的次數用完了，明天再聊' : null)

  const ask = async (raw: string) => {
    const question = raw.trim()
    if (!question || asking || off) return
    setText('')
    setError(null)
    setAsking(question)
    onThinking(true)
    try {
      const r = await askAssistant(question, conversation, null, name)
      setList((l) => [...l, { ...r, question }])
      onAnswer(r.answer ?? '')
    } catch (e) {
      setText((t) => t || question) // 失敗時把問題放回輸入框，不用重打
      setError((e as Error).message)
    }
    onThinking(false)
    setAsking(null)
    void loadUsage()
  }

  const rename = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setPetPrefs({ name: cleanPetName(new FormData(e.currentTarget).get('name')) })
    setRenaming(false)
  }

  return (
    <div
      ref={panel}
      className="pet-chat"
      role="dialog"
      aria-label={`和${name}聊天`}
      hidden={!open}
      style={{ left: Math.max(12, Math.min(anchor - PANEL_W / 2, window.innerWidth - PANEL_W - 24)) }}
    >
      <header>
        {renaming ? (
          <form className="pet-rename" onSubmit={rename}>
            <input name="name" defaultValue={name} maxLength={MAX_PET_NAME} aria-label="寵物的名字" autoFocus />
            <button className="small">改名</button>
          </form>
        ) : (
          <>
            <strong>{name}</strong>
            <button className="icon-btn" title="改名字" aria-label="改名字" onClick={() => setRenaming(true)}>
              <Pencil size={14} />
            </button>
          </>
        )}
        <span style={{ flex: 1 }} />
        <Link to="/ai" className="icon-btn" title="在工具人 AI 看完整對話" aria-label="在工具人 AI 看完整對話">
          <Maximize2 size={15} />
        </Link>
        <button className="icon-btn" title="關閉" aria-label="關閉" onClick={onClose}>
          <X size={17} />
        </button>
      </header>

      <div ref={log} className="pet-log" aria-live="polite">
        {list.length === 0 && !asking && <p className="pet-hello">嗨，我是{name}！可以跟我聊天，也可以問我夜城的事。</p>}
        {list.map((q) => (
          <div key={q.id} className="ai-turn">
            <p className="ai-q">{q.question}</p>
            <div>
              <AnswerText text={q.answer ?? ''} />
              {q.sources.length > 0 && <small className="muted">參考：{q.sources.join('、')}</small>}
            </div>
          </div>
        ))}
        {asking && (
          <div className="ai-turn">
            <p className="ai-q">{asking}</p>
            <div className="ai-thinking" role="status" aria-label={`${name}正在想`}>
              <i />
              <i />
              <i />
            </div>
          </div>
        )}
        {error && <p className="error small-text">{error}</p>}
      </div>

      <div className="pet-acts">
        {acts.map(({ act, label, icon: Icon }) => (
          <button key={act} className="ghost small" onClick={() => onAct(act)}>
            <Icon size={14} /> {label}
          </button>
        ))}
      </div>

      {off ? (
        <p className="muted small-text pet-off">{off}</p>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void ask(text)
          }}
        >
          <div className="ai-input">
            <textarea
              ref={input}
              rows={1}
              maxLength={MAX_QUESTION}
              value={text}
              aria-label={`跟${name}說`}
              placeholder={`跟${name}說說話`}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                // 注音、拼音選字時的 Enter 不送出
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  void ask(text)
                }
              }}
            />
            <button disabled={!text.trim() || !!asking} aria-label="送出">
              <SendHorizontal size={17} />
            </button>
          </div>
          <small className="muted">
            {left !== null && `今天還能聊 ${left} 句。`}內容會送到外部 AI（Groq），請不要輸入個資。
          </small>
        </form>
      )}
    </div>
  )
}
