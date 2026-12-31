import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { AtSign, CalendarDays, MessageCircle, SendHorizontal, Smile, Trash2, X } from 'lucide-react'
import { CHAT_MAX, type ChatLine } from '../lib/streetChat'
import { chatTokens, mentions, pickEvent, pickMember, withTokens, type ChatEvent, type Pick } from '../lib/streetChatTags'
import { formatTime, shortDate } from '../lib/date'
import { useKeyboardRoom } from '../lib/keyboard'
import { useMembers } from '../lib/members'
import type { Person } from '../lib/street'
import type { Profile } from '../lib/supabase'
import { useUI } from '../lib/ui'
import Avatar from './Avatar'
import { EmojiPanel } from './EmojiPicker'

const FADE = 15_000 // 沒在聊天時，新訊息顯示多久

interface Option extends Pick {
  key: string
  icon: ReactNode
  note?: string
}

/** 按鈕不搶走輸入框的焦點 */
const keep = (e: { preventDefault: () => void }) => e.preventDefault()

/** 街道聊天：電腦在左下角，平板是蓋在上方的一張紙，手機靠在左邊 */
export default function StreetChat({
  lines,
  me,
  admin,
  sheet,
  dock,
  open,
  muted,
  here,
  events,
  tags,
  onOpen,
  onSay,
  onUnsay,
}: {
  /** 已經拿掉被禁聲的人 */
  lines: ChatLine[]
  me: string
  admin: boolean
  /** 觸控裝置 */
  sheet: boolean
  /** 手機橫向 */
  dock: boolean
  open: boolean
  muted: boolean
  /** 正在街上的人，標記時排在前面 */
  here: Person[]
  events: ChatEvent[]
  /** 可以標記夥伴與活動；還沒執行 0092 時不行 */
  tags: boolean
  onOpen: (open: boolean) => void
  onSay: (text: string) => Promise<void>
  onUnsay: (id: number) => Promise<void>
}) {
  const { toast } = useUI()
  const [text, setText] = useState('')
  const [caret, setCaret] = useState(0)
  const [picks, setPicks] = useState<Pick[]>([])
  const [emoji, setEmoji] = useState(false)
  const [chosen, setChosen] = useState(0)
  const [hushed, setHushed] = useState(-1) // 按 Esc 收起了哪個位置的建議
  const [busy, setBusy] = useState(false)
  const box = useRef<HTMLElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  // 插入文字後，在下一個按鍵之前就把游標移到後面
  const moveTo = useRef<number | null>(null)
  useLayoutEffect(() => {
    if (moveTo.current === null) return
    input.current?.setSelectionRange(moveTo.current, moveTo.current)
    moveTo.current = null
  }, [text])
  const staff = useMembers()
  useKeyboardRoom(box, sheet && open)
  // 新訊息顯示一陣子再淡掉
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 3000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => {
    if (open) input.current?.focus({ preventScroll: true })
    else {
      input.current?.blur()
      setEmoji(false)
    }
  }, [open])
  const last = lines.at(-1)?.id
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight
  }, [last, open])

  // 游標前面正在打 @ 或 # 時，列出可以標記的人或活動
  const typing = tags && open && !emoji ? /(^|[^A-Za-z0-9])([@#])([^\s@#]*)$/.exec(text.slice(0, caret)) : null
  const mark = typing?.[2]
  const query = typing?.[3].toLowerCase() ?? ''
  const start = typing ? caret - typing[3].length - 1 : -1
  const options = useMemo((): Option[] => {
    if (!mark) return []
    if (mark === '#')
      return events
        .filter((e) => e.name.toLowerCase().includes(query))
        .slice(0, 8)
        .map((e) => ({ ...pickEvent(e), key: e.path, icon: <CalendarDays size={16} />, note: e.past ? '已結束' : e.starts_on ? shortDate(e.starts_on) : '日期未定' }))
    const seen = new Set([me])
    const pics = new Map(staff.map((p) => [p.id, p]))
    return [...here.map((p) => ({ ...p, on: true })), ...staff.map((p) => ({ ...p, on: false }))]
      .filter((p) => !seen.has(p.id) && seen.add(p.id) && p.display_name && p.display_name.toLowerCase().includes(query))
      .slice(0, 8)
      .map((p) => ({ ...pickMember(p.id, p.display_name!), key: p.id, icon: <Avatar profile={pics.get(p.id) ?? (p as Profile)} size={20} />, note: p.on ? '在街上' : undefined }))
  }, [mark, query, events, here, staff, me])
  const suggesting = !!typing && start !== hushed
  const index = Math.min(chosen, options.length - 1)

  /** 把 from 到游標的文字換成 words，再把游標放到後面 */
  const put = (words: string, from = caret, focus = true) => {
    const next = text.slice(0, from) + words + text.slice(caret)
    if (next.length > CHAT_MAX) return void toast(`一次最多 ${CHAT_MAX} 個字`, 'info')
    const at = from + words.length
    setText(next)
    setCaret(at)
    setChosen(0)
    setHushed(-1)
    moveTo.current = at
    if (focus) input.current?.focus({ preventScroll: true })
  }
  const choose = (o: Option) => {
    setPicks((old) => [...old.filter((p) => p.shown !== o.shown), { shown: o.shown, token: o.token }])
    put(`${o.shown} `, start)
  }
  const startMark = (c: '@' | '#') => {
    setEmoji(false)
    if (mark === c && suggesting) return
    // 前面是英文或數字時要隔開，不然會被當成信箱
    put(/[A-Za-z0-9]$/.test(text.slice(0, caret)) ? ` ${c}` : c)
  }

  const send = async (e: FormEvent) => {
    e.preventDefault()
    const words = text.trim()
    // 沒打字就按 Enter：關掉，回去走路
    if (!words) return onOpen(false)
    if (busy) return
    setBusy(true)
    try {
      await onSay(withTokens(words, picks))
      setText('')
      setCaret(0)
      setPicks([])
      setEmoji(false)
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
    <section ref={box} className={`street-chat ${sheet ? 'sheet' : ''} ${dock ? 'dock' : ''} ${open ? 'open' : ''}`} aria-label="街道聊天">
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
          <p key={l.id} className={l.user_id !== me && mentions(l.body, me) ? 'to-me' : undefined}>
            {open && <time>{formatTime(l.created_at)}</time>}
            <b className={l.user_id === me ? 'mine' : undefined}>{l.name ?? '未命名'}</b>
            <span>
              {chatTokens(l.body).map((t, i) =>
                t.type === 'text' ? (
                  t.text
                ) : t.type === 'member' ? (
                  <span key={i} className="chat-at">
                    @{t.name}
                  </span>
                ) : (
                  <Link key={i} to={t.path} className="chat-event" title={`前往「${t.name}」`} onMouseDown={keep}>
                    <CalendarDays size={13} /> {t.name}
                  </Link>
                ),
              )}
            </span>
            {open && (admin || l.user_id === me) && (
              <button className="icon-btn" aria-label="收回這則訊息" title="收回" onMouseDown={keep} onClick={() => void remove(l.id)}>
                <Trash2 size={13} />
              </button>
            )}
          </p>
        ))}
      </div>
      {open && emoji && (
        <div className="chat-panel" role="dialog" aria-label="選擇表情符號" onMouseDown={keep}>
          {/* 手機挑表情時不叫出鍵盤，才看得到清單 */}
          <EmojiPanel onPick={(e) => put(e, caret, !sheet)} />
        </div>
      )}
      {suggesting && (
        <div className="chat-panel" role="listbox" id="chat-options" aria-label={mark === '@' ? '標記夥伴' : '標記活動'} onMouseDown={keep}>
          {options.map((o, i) => (
            <button key={o.key} id={`chat-option-${i}`} type="button" role="option" aria-selected={i === index} className="chat-option" onClick={() => choose(o)}>
              {o.icon}
              <span>{o.shown.slice(1)}</span>
              {o.note && <small>{o.note}</small>}
            </button>
          ))}
          {!options.length && <p className="muted">{mark === '@' ? '找不到這個夥伴' : events.length ? '找不到這個活動' : '目前沒有公開的活動'}</p>}
        </div>
      )}
      <form onSubmit={(e) => void send(e)}>
        {!sheet && !open && <MessageCircle size={16} />}
        <input
          ref={input}
          value={text}
          maxLength={CHAT_MAX}
          disabled={muted}
          enterKeyHint="send"
          autoComplete="off"
          aria-label="輸入聊天內容"
          aria-controls={suggesting ? 'chat-options' : undefined}
          aria-activedescendant={suggesting && options.length ? `chat-option-${index}` : undefined}
          placeholder={muted ? '你目前被禁聲' : open ? '說點什麼…' : '按 Enter 聊天'}
          onChange={(e) => {
            setText(e.target.value)
            setCaret(e.target.selectionStart ?? e.target.value.length)
            setChosen(0)
            setHushed(-1)
          }}
          onSelect={(e) => setCaret(e.currentTarget.selectionStart ?? 0)}
          onFocus={() => {
            if (sheet) setEmoji(false)
            onOpen(true)
          }}
          onBlur={() => !sheet && !text && onOpen(false)}
          onKeyDown={(e) => {
            // 注音、拼音選字中的按鍵留給輸入法
            if (e.nativeEvent.isComposing) {
              if (e.key === 'Enter') e.preventDefault()
              return
            }
            if (suggesting && options.length) {
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault()
                return setChosen((index + (e.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length)
              }
              if (e.key === 'Enter' || e.key === 'Tab') {
                e.preventDefault()
                return choose(options[index])
              }
            }
            if (e.key !== 'Escape') return
            if (emoji) setEmoji(false)
            else if (suggesting) setHushed(start)
            else onOpen(false)
          }}
        />
        {open && !muted && (
          <>
            {tags && (
              <>
                <button type="button" className="icon-btn" aria-label="標記夥伴" title="標記夥伴（@）" onMouseDown={keep} onClick={() => startMark('@')}>
                  <AtSign size={17} />
                </button>
                <button type="button" className="icon-btn" aria-label="標記活動" title="標記活動（#）" onMouseDown={keep} onClick={() => startMark('#')}>
                  <CalendarDays size={17} />
                </button>
              </>
            )}
            <button
              type="button"
              className="icon-btn"
              aria-label="插入表情符號"
              title="插入表情符號"
              aria-expanded={emoji}
              onMouseDown={keep}
              onClick={() => {
                if (sheet && !emoji) input.current?.blur()
                setEmoji(!emoji)
              }}
            >
              <Smile size={17} />
            </button>
          </>
        )}
        {(sheet || open) && (
          <button className="icon-btn" aria-label="送出" disabled={busy || muted || !text.trim()} onMouseDown={keep}>
            <SendHorizontal size={17} />
          </button>
        )}
      </form>
    </section>
  )
}
