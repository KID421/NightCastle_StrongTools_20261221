import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ArrowDown, AtSign, CalendarDays, MessageCircle, Plus, SendHorizontal, Smile, Trash2, X } from 'lucide-react'
import { CHAT_MAX, type ChatLine } from '../lib/streetChat'
import { chatPlain, mentions, pickEvent, pickMember, withTokens, type ChatEvent, type Pick } from '../lib/streetChatTags'
import { formatTime, shortDate } from '../lib/date'
import { useKeyboardRoom } from '../lib/keyboard'
import { useMembers } from '../lib/members'
import type { Person } from '../lib/street'
import type { Profile } from '../lib/supabase'
import { useUI } from '../lib/ui'
import Avatar from './Avatar'
import { EmojiPanel } from './EmojiPicker'
import StreetChatBody from './StreetChatBody'

const FADE = 15_000 // 沒在聊天時，新訊息顯示多久
const JOIN = 3 * 60_000 // 同一個人在這段時間內連續說話，只顯示一次名字

interface Option extends Pick {
  key: string
  icon: ReactNode
  note?: string
}

/** 按鈕不搶走輸入框的焦點 */
const keep = (e: { preventDefault: () => void }) => e.preventDefault()

/** 街道聊天：電腦在左下角，平板是蓋在上方的一張紙，手機靠在左邊。觸控裝置用大一點的對話泡泡 */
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
  const [tools, setTools] = useState(false) // 觸控裝置：展開輸入框旁的「＋」
  const [picked, setPicked] = useState<number | null>(null) // 觸控裝置：點了哪一則訊息
  const [missed, setMissed] = useState(false) // 往上翻舊訊息時，下面來了新的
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

  // 觸控裝置先看訊息，點輸入框才叫出鍵盤
  useEffect(() => {
    if (!open) {
      input.current?.blur()
      setEmoji(false)
      setTools(false)
      setPicked(null)
    } else if (!sheet) input.current?.focus({ preventScroll: true })
  }, [open, sheet])

  // 停在最下面時跟著新訊息捲動；正在往上翻就不打斷，改顯示「新訊息」
  const stick = useRef(true)
  const toEnd = () => {
    stick.current = true
    setMissed(false)
    if (list.current) list.current.scrollTop = list.current.scrollHeight
  }
  useEffect(toEnd, [open])
  const last = lines.at(-1)
  const lastId = last?.id ?? 0
  const lastMine = last?.user_id === me
  const seen = useRef(lastId)
  useEffect(() => {
    const fresh = lastId > seen.current
    seen.current = lastId
    if (!sheet || stick.current || (fresh && lastMine)) toEnd()
    else if (fresh) setMissed(true)
  }, [lastId, lastMine, sheet])
  // 鍵盤或表情清單打開、列表變矮時，最後一則還是要看得到
  useEffect(() => {
    const el = list.current
    if (!sheet || !open || !el) return
    const watch = new ResizeObserver(() => {
      if (stick.current) el.scrollTop = el.scrollHeight
    })
    watch.observe(el)
    return () => watch.disconnect()
  }, [sheet, open])
  // 點最下面的訊息時，冒出來的按鈕要看得到
  useEffect(() => {
    const el = list.current
    const acts = el?.querySelector<HTMLElement>('.chat-acts.on')
    if (!el || !acts) return
    el.scrollTop = Math.max(el.scrollTop, acts.offsetTop + acts.offsetHeight - el.offsetTop - el.clientHeight)
  }, [picked])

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
    setTools(false)
    if (mark === c && suggesting) return
    // 前面是英文或數字時要隔開，不然會被當成信箱
    put(/[A-Za-z0-9]$/.test(text.slice(0, caret)) ? ` ${c}` : c)
  }
  /** 點訊息後直接標記說話的人 */
  const reply = (l: ChatLine) => {
    const p = pickMember(l.user_id, l.name!)
    setPicks((old) => [...old.filter((x) => x.shown !== p.shown), p])
    setPicked(null)
    put(`${/[A-Za-z0-9]$/.test(text.slice(0, caret)) ? ' ' : ''}${p.shown} `)
  }
  const toggleEmoji = () => {
    if (sheet && !emoji) input.current?.blur()
    setTools(false)
    setEmoji(!emoji)
  }

  const send = async (e: FormEvent) => {
    e.preventDefault()
    const words = text.trim()
    // 沒打字就按 Enter：關掉，回去走路
    if (!words) return sheet ? input.current?.blur() : onOpen(false)
    if (busy) return
    setBusy(true)
    try {
      await onSay(withTokens(words, picks))
      setText('')
      setCaret(0)
      setPicks([])
      setEmoji(false)
      setTools(false)
      if (!sheet) onOpen(false)
    } catch (err) {
      toast((err as Error).message, 'error')
    } finally {
      setBusy(false)
    }
  }
  const remove = (id: number) => onUnsay(id).catch((e: Error) => toast(e.message, 'error'))

  const shown = open ? lines : lines.filter((l) => now - Date.parse(l.created_at) < FADE).slice(sheet ? -3 : -5)
  // 觸控裝置沒打開聊天時，在聊天按鈕下面預覽新訊息，點一下就打開
  if (sheet && !open)
    return shown.length ? (
      <button className="chat-peek" title="打開聊天" onClick={() => onOpen(true)}>
        {shown.map((l) => (
          <span key={l.id} className={l.user_id !== me && mentions(l.body, me) ? 'to-me' : undefined}>
            <b>{l.name ?? '未命名'}</b> {chatPlain(l.body)}
          </span>
        ))}
      </button>
    ) : null

  const faces = new Map<string, Person | Profile>([...here, ...staff].map((p) => [p.id, p]))
  const bubble = (l: ChatLine, i: number) => {
    const mine = l.user_id === me
    const before = shown[i - 1]
    const joined = before?.user_id === l.user_id && Date.parse(l.created_at) - Date.parse(before.created_at) < JOIN
    const canMark = tags && !mine && !muted && !!l.name
    const canRemove = admin || mine
    return (
      <div key={l.id} className={`chat-row ${mine ? 'mine' : ''} ${joined ? 'joined' : ''} ${!mine && mentions(l.body, me) ? 'to-me' : ''}`}>
        {!mine && <span className="chat-face">{!joined && <Avatar profile={(faces.get(l.user_id) ?? { display_name: l.name }) as Profile} size={32} />}</span>}
        <div className="chat-words">
          {!joined && (
            <small>
              {!mine && <b>{l.name ?? '未命名'}</b>}
              <time>{formatTime(l.created_at)}</time>
            </small>
          )}
          <div
            className="chat-bubble"
            onClick={(e) => {
              if (!(e.target as HTMLElement).closest('a') && !window.getSelection()?.toString()) setPicked(picked === l.id ? null : l.id)
            }}
          >
            <StreetChatBody body={l.body} />
          </div>
          {(canMark || canRemove) && (
            <div className={`chat-acts ${picked === l.id ? 'on' : ''}`}>
              {canMark && (
                <button type="button" aria-label={`標記 ${l.name}`} onClick={() => reply(l)}>
                  <AtSign size={15} /> 標記
                </button>
              )}
              {canRemove && (
                <button type="button" aria-label="收回這則訊息" onClick={() => void remove(l.id)}>
                  <Trash2 size={15} /> 收回
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    )
  }

  return (
    <section ref={box} className={`street-chat ${sheet ? 'sheet' : ''} ${dock ? 'dock' : ''} ${open ? 'open' : ''}`} aria-label="街道聊天">
      {sheet && (
        <header>
          <strong>街道聊天</strong>
          <small>{here.length + 1} 人在街上・訊息只留 24 小時</small>
          <button className="icon-btn" aria-label="關閉聊天" onClick={() => onOpen(false)}>
            <X size={22} />
          </button>
        </header>
      )}
      <div
        className="street-chat-list"
        ref={list}
        role="log"
        aria-live="polite"
        onScroll={(e) => {
          const el = e.currentTarget
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
          if (stick.current) setMissed(false)
        }}
      >
        {open && !lines.length && <p className="muted">還沒有人說話，先打個招呼吧。</p>}
        {sheet ? shown.map(bubble) : shown.map((l) => (
          <p key={l.id} className={l.user_id !== me && mentions(l.body, me) ? 'to-me' : undefined}>
            {open && <time>{formatTime(l.created_at)}</time>}
            <b className={l.user_id === me ? 'mine' : undefined}>{l.name ?? '未命名'}</b>
            <StreetChatBody body={l.body} />
            {open && (admin || l.user_id === me) && (
              <button className="icon-btn" aria-label="收回這則訊息" title="收回" onMouseDown={keep} onClick={() => void remove(l.id)}>
                <Trash2 size={13} />
              </button>
            )}
          </p>
        ))}
      </div>
      {sheet && missed && (
        <button type="button" className="chat-missed" onMouseDown={keep} onClick={toEnd}>
          <ArrowDown size={15} /> 新訊息
        </button>
      )}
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
      {sheet && tools && !muted && (
        <div className="chat-tools" onMouseDown={keep}>
          {tags && (
            <>
              <button type="button" onClick={() => startMark('@')}>
                <AtSign size={18} /> 夥伴
              </button>
              <button type="button" onClick={() => startMark('#')}>
                <CalendarDays size={18} /> 活動
              </button>
            </>
          )}
          <button type="button" onClick={toggleEmoji}>
            <Smile size={18} /> 表情
          </button>
        </div>
      )}
      <form onSubmit={(e) => void send(e)}>
        {!sheet && !open && <MessageCircle size={16} />}
        {sheet && !muted && (
          <button
            type="button"
            className={`icon-btn chat-more ${tools || emoji ? 'on' : ''}`}
            aria-label={tools || emoji ? '收起' : '標記與表情'}
            aria-expanded={tools || emoji}
            onMouseDown={keep}
            onClick={() => {
              setTools(!tools && !emoji)
              setEmoji(false)
            }}
          >
            <Plus size={22} />
          </button>
        )}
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
        {!sheet && open && !muted && (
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
              onClick={toggleEmoji}
            >
              <Smile size={17} />
            </button>
          </>
        )}
        {(sheet || open) && (
          <button className="icon-btn chat-send" aria-label="送出" disabled={busy || muted || !text.trim()} onMouseDown={keep}>
            <SendHorizontal size={sheet ? 20 : 17} />
          </button>
        )}
      </form>
    </section>
  )
}
