import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Bot, MessageSquarePlus, SendHorizontal, ThumbsDown, ThumbsUp, Trash2 } from 'lucide-react'
import {
  aiAudiences,
  askAssistant,
  currentConversation,
  MAX_QUESTION,
  newConversation,
  type AiAudience,
  type AiQuestion,
  type AiUsage,
} from '../../lib/assistant'
import { supabase } from '../../lib/supabase'
import { useUI } from '../../lib/ui'
import AnswerText from './AnswerText'

const examples = ['你可以回答哪些問題？', '最近有什麼活動？', '要怎麼加入夜城 Discord？']

export default function AskTab({ admin }: { admin: boolean }) {
  const { toast, confirm } = useUI()
  const [conversation, setConversation] = useState(currentConversation)
  const [list, setList] = useState<AiQuestion[] | null>(null)
  const [usage, setUsage] = useState<AiUsage | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [asking, setAsking] = useState<string | null>(null)
  const [as, setAs] = useState<AiAudience>('admin')
  const end = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)

  const loadUsage = useCallback(async () => {
    const { data, error } = await supabase.rpc('ai_status')
    if (error) setError(error.code === 'PGRST202' ? '工具人 AI 還沒啟用（管理員請先執行 0052 的 SQL）' : `讀取失敗：${error.message}`)
    else setUsage(data as AiUsage)
  }, [])

  useEffect(() => {
    void supabase
      .from('ai_questions')
      .select('id, question, answer, sources, status, audience, feedback, created_at')
      .eq('conversation', conversation)
      .in('status', ['answered', 'unanswered'])
      .order('created_at', { ascending: false })
      .limit(30)
      .then(({ data }) => setList(((data as AiQuestion[] | null) ?? []).reverse()))
  }, [conversation])
  useEffect(() => {
    void Promise.resolve().then(loadUsage)
  }, [loadUsage])
  useEffect(() => {
    if (list?.length || asking) end.current?.scrollIntoView({ block: 'end' })
  }, [list, asking])

  const ask = async (raw: string) => {
    const question = raw.trim()
    if (!question || asking) return
    setText('')
    setAsking(question)
    try {
      const r = await askAssistant(question, conversation, admin && as !== 'admin' ? as : null)
      const row: AiQuestion = { ...r, question, audience: as, feedback: null, created_at: new Date().toISOString() }
      setList((l) => [...(l ?? []), row])
    } catch (e) {
      setText(question) // 失敗時把問題放回輸入框，不用重打
      toast((e as Error).message, 'error')
    }
    setAsking(null)
    void loadUsage()
    input.current?.focus()
  }

  const rate = async (q: AiQuestion, value: 1 | -1) => {
    const feedback = q.feedback === value ? null : value
    const { error } = await supabase.rpc('ai_rate', { p_id: q.id, p_value: feedback })
    if (error) return toast(error.message, 'error')
    setList((l) => (l ?? []).map((x) => (x.id === q.id ? { ...x, feedback } : x)))
  }

  const start = () => {
    setList([])
    setConversation(newConversation())
    input.current?.focus()
  }

  const clear = async () => {
    const ok = await confirm({
      title: '刪除你的所有提問紀錄？',
      body: '包含之前的對話，刪除後無法復原。今天的提問次數不會重算。',
      danger: true,
      okLabel: '刪除',
    })
    if (!ok) return
    const { error } = await supabase.from('ai_questions').delete().not('id', 'is', null)
    if (error) return toast(error.message, 'error')
    toast('已刪除提問紀錄')
    start()
  }

  if (error) return <p className="error">{error}</p>
  if (!list || !usage) return <div className="skeleton" style={{ height: 320 }} />

  const left = usage.limit === null ? null : Math.max(0, usage.limit - usage.used)
  const off = !usage.enabled || left === 0

  return (
    <div className="ai-chat">
      <div className="ai-log" aria-live="polite">
        {list.length === 0 && !asking && (
          <div className="ai-welcome">
            <Bot size={40} strokeWidth={1.5} />
            <strong>想知道夜城的什麼事？</strong>
            <div className="chips">
              {examples.map((x) => (
                <button key={x} className="chip-btn" disabled={off} onClick={() => void ask(x)}>
                  {x}
                </button>
              ))}
            </div>
          </div>
        )}
        {list.map((q) => (
          <div key={q.id} className="ai-turn">
            <p className="ai-q">{q.question}</p>
            <div className="ai-a">
              <AnswerText text={q.answer ?? ''} />
              <div className="ai-meta">
                {q.sources.length > 0 && <span className="muted">參考：{q.sources.join('、')}</span>}
                <span style={{ flex: 1 }} />
                <button className={`icon-btn ${q.feedback === 1 ? 'on' : ''}`} title="有幫助" aria-label="有幫助" aria-pressed={q.feedback === 1} onClick={() => void rate(q, 1)}>
                  <ThumbsUp size={15} />
                </button>
                <button className={`icon-btn ${q.feedback === -1 ? 'on' : ''}`} title="沒幫助" aria-label="沒幫助" aria-pressed={q.feedback === -1} onClick={() => void rate(q, -1)}>
                  <ThumbsDown size={15} />
                </button>
              </div>
            </div>
          </div>
        ))}
        {asking && (
          <div className="ai-turn">
            <p className="ai-q">{asking}</p>
            <div className="ai-a ai-thinking" role="status" aria-label="正在找答案">
              <i />
              <i />
              <i />
            </div>
          </div>
        )}
        <div ref={end} />
      </div>

      <form
        className="ai-form"
        onSubmit={(e: FormEvent) => {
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
            disabled={off}
            aria-label="問題"
            placeholder={!usage.enabled ? '工具人 AI 目前暫停使用' : left === 0 ? '今天的提問次數用完了，明天再來' : '輸入問題'}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              // 注音、拼音選字時的 Enter 不送出
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                void ask(text)
              }
            }}
          />
          <button disabled={off || !text.trim() || !!asking} aria-label="送出">
            <SendHorizontal size={17} />
          </button>
        </div>
        <div className="ai-tools">
          {left !== null && <span className="muted">今天還能問 {left} 題</span>}
          {admin && (
            <label className="muted">
              用
              <select value={as} onChange={(e) => setAs(e.target.value as AiAudience)} aria-label="用哪個身份的資料回答">
                <option value="admin">管理員</option>
                <option value="staff">夥伴</option>
                <option value="community">一般成員</option>
              </select>
              看得到的資料回答
            </label>
          )}
          <span style={{ flex: 1 }} />
          <button type="button" className="ghost small" disabled={!list.length || !!asking} onClick={start}>
            <MessageSquarePlus size={14} /> 新對話
          </button>
          <button type="button" className="ghost small" disabled={!!asking} onClick={() => void clear()}>
            <Trash2 size={14} /> 刪除紀錄
          </button>
        </div>
        <p className="muted small-text">
          問題會送到外部 AI 服務（Groq）產生回答，請不要輸入密碼或個資。管理員看得到問題內容，但看不到是誰問的；紀錄保留 90 天。
          {admin && as !== 'admin' && ` 目前只會用到開放給「${aiAudiences[as]}」的資料。`}
        </p>
      </form>
    </div>
  )
}
