import { useEffect, useRef, useState, type FormEvent } from 'react'
import { MessageCircle, SendHorizontal, Trash2, X } from 'lucide-react'
import { CHAT_MAX, type ChatLine } from '../lib/streetChat'
import { formatTime } from '../lib/date'
import { useUI } from '../lib/ui'

const FADE = 15_000 // 沒在聊天時，新訊息顯示多久

/** 街道聊天：電腦在左下角，手機是蓋在上方的一張紙 */
export default function StreetChat({
  lines,
  me,
  admin,
  sheet,
  open,
  muted,
  onOpen,
  onSay,
  onUnsay,
}: {
  /** 已經拿掉被禁聲的人 */
  lines: ChatLine[]
  me: string
  admin: boolean
  /** 手機版 */
  sheet: boolean
  open: boolean
  muted: boolean
  onOpen: (open: boolean) => void
  onSay: (text: string) => Promise<void>
  onUnsay: (id: number) => Promise<void>
}) {
  const { toast } = useUI()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  // 新訊息顯示一陣子再淡掉
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 3000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => {
    if (open) input.current?.focus()
    else input.current?.blur()
  }, [open])
  const last = lines.at(-1)?.id
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight
  }, [last, open])

  const send = async (e: FormEvent) => {
    e.preventDefault()
    const words = text.trim()
    // 沒打字就按 Enter：關掉，回去走路
    if (!words) return onOpen(false)
    if (busy) return
    setBusy(true)
    try {
      await onSay(words)
      setText('')
      if (!sheet) onOpen(false)
    } catch (err) {
      toast((err as Error).message, 'error')
    } finally {
      setBusy(false)
    }
  }
  const remove = (id: number) => onUnsay(id).catch((e: Error) => toast(e.message, 'error'))

  if (sheet && !open) return null
  const shown = open ? lines : lines.filter((l) => now - Date.parse(l.created_at) < FADE).slice(-5)
  return (
    <section className={`street-chat ${sheet ? 'sheet' : ''} ${open ? 'open' : ''}`} aria-label="街道聊天">
      {sheet && (
        <header>
          <strong>街道聊天</strong>
          <small>訊息只留 24 小時</small>
          <button className="icon-btn" aria-label="關閉聊天" onClick={() => onOpen(false)}>
            <X size={18} />
          </button>
        </header>
      )}
      <div className="street-chat-list" ref={list} role="log" aria-live="polite">
        {open && !lines.length && <p className="muted">還沒有人說話，先打個招呼吧。</p>}
        {shown.map((l) => (
          <p key={l.id}>
            {open && <time>{formatTime(l.created_at)}</time>}
            <b className={l.user_id === me ? 'mine' : undefined}>{l.name ?? '未命名'}</b>
            <span>{l.body}</span>
            {open && (admin || l.user_id === me) && (
              <button className="icon-btn" aria-label="收回這則訊息" title="收回" onMouseDown={(e) => e.preventDefault()} onClick={() => void remove(l.id)}>
                <Trash2 size={13} />
              </button>
            )}
          </p>
        ))}
      </div>
      <form onSubmit={(e) => void send(e)}>
        {!sheet && <MessageCircle size={16} />}
        <input
          ref={input}
          value={text}
          maxLength={CHAT_MAX}
          disabled={muted}
          enterKeyHint="send"
          autoComplete="off"
          aria-label="輸入聊天內容"
          placeholder={muted ? '你目前被禁聲' : open ? '說點什麼…' : '按 Enter 聊天'}
          onChange={(e) => setText(e.target.value)}
          onFocus={() => onOpen(true)}
          onBlur={() => !sheet && !text && onOpen(false)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onOpen(false)
            // 注音、拼音選字中的 Enter 不送出
            if (e.key === 'Enter' && e.nativeEvent.isComposing) e.preventDefault()
          }}
        />
        {(sheet || open) && (
          <button className="icon-btn" aria-label="送出" disabled={busy || muted || !text.trim()} onMouseDown={(e) => e.preventDefault()}>
            <SendHorizontal size={17} />
          </button>
        )}
      </form>
    </section>
  )
}
