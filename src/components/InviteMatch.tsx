import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Search, UserPlus, X } from 'lucide-react'
import type { Profile } from '../lib/supabase'
import { addInvites, addedText, type Invite } from '../lib/invites'
import { findPeople, knownPeople, rank, type DcPerson } from '../lib/dcMatch'
import { useUI } from '../lib/ui'
import { Face } from './InviteRows'

const NAME_ONLY = 'name'
const SHOWN = 8

interface Row {
  name: string
  /** 換別的字找時用的字 */
  word: string
  options: { person: DcPerson; near: number }[] | null
  /** Discord ID、NAME_ONLY，或還沒選 */
  pick: string | null
  more: boolean
}

/** 名字完全一樣而且只有一位才自動選，其他都留給人確認 */
const autoPick = (options: Row['options']) => {
  const same = (options ?? []).filter((o) => o.near === 0)
  return same.length === 1 ? same[0].person.id : null
}

/** 把一串名字對上夜城的 DC 帳號，再加進邀請名單 */
export default function InviteMatch({
  projectId,
  names,
  invites,
  members,
  onAdded,
  onClose,
}: {
  projectId: string
  names: string[]
  invites: Invite[]
  members: Profile[]
  onAdded: () => void
  /** left：還沒處理的名字 */
  onClose: (left: string[]) => void
}) {
  const { toast } = useUI()
  const [rows, setRows] = useState<Row[]>(() => names.map((name) => ({ name, word: name, options: null, pick: null, more: false })))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [round, setRound] = useState(0)
  const known = useRef<DcPerson[]>([])
  const pending = useRef<string[]>(names)
  const people = useRef(members)
  useEffect(() => {
    people.current = members
  })

  const patch = (name: string, change: Partial<Row>) => setRows((rs) => rs.map((r) => (r.name === name ? { ...r, ...change } : r)))

  useEffect(() => {
    let stop = false
    const run = async () => {
      known.current = await knownPeople(people.current)
      await findPeople(
        pending.current,
        people.current,
        (found) => {
          if (stop) return
          pending.current = pending.current.filter((n) => !found.has(n))
          setRows((rs) =>
            rs.map((r) => {
              const hit = found.get(r.name)
              if (!hit) return r
              const options = rank(r.name, [...hit, ...known.current])
              return { ...r, options, pick: autoPick(options) }
            }),
          )
        },
        () => stop,
      )
    }
    run().catch((e: Error) => !stop && setError(e.message))
    return () => {
      stop = true
    }
  }, [round])

  const search = async (r: Row) => {
    const word = r.word.trim()
    if (!word) return
    patch(r.name, { options: null, pick: null })
    try {
      await findPeople([word], people.current, (found) => patch(r.name, { options: rank(word, [...(found.get(word) ?? []), ...known.current]) }), () => false)
    } catch (e) {
      patch(r.name, { options: r.options ?? [], pick: r.pick })
      toast((e as Error).message, 'error')
    }
  }

  const listed = useMemo(
    () => ({
      ids: new Set(invites.map((i) => i.discord_id).filter(Boolean)),
      // 只有名字、還沒對上帳號的不算，讓它可以補上帳號
      names: new Set(invites.filter((i) => i.discord_id).map((i) => i.name.trim().toLowerCase())),
    }),
    [invites],
  )
  // 同一個帳號被兩個名字選到時，要人確認
  const twice = new Set(rows.map((r) => r.pick).filter((p, i, all) => p && p !== NAME_ONLY && all.indexOf(p) !== i))
  const stateOf = (r: Row) =>
    (r.pick && listed.ids.has(r.pick)) || (!r.pick && listed.names.has(r.name.toLowerCase()))
      ? 'listed'
      : r.pick && !twice.has(r.pick)
        ? 'ready'
        : !r.options
          ? 'wait'
          : r.options.length
            ? 'ask'
            : 'none'
  const of = (s: ReturnType<typeof stateOf>) => rows.filter((r) => stateOf(r) === s)
  const ready = of('ready')
  const waiting = of('wait').length

  const add = async () => {
    setBusy(true)
    try {
      const r = await addInvites(projectId, ready.map((x) => ({ name: x.name, discord_id: x.pick === NAME_ONLY ? undefined : x.pick! })))
      toast(addedText(r))
      const done = new Set([...ready, ...of('listed')].map((x) => x.name))
      const left = rows.filter((x) => !done.has(x.name))
      setRows(left)
      onAdded()
      if (!left.length) onClose([])
    } catch (e) {
      toast((e as Error).message, 'error')
    }
    setBusy(false)
  }

  const sections = [
    { id: 'ask', label: '請確認是哪一位' },
    { id: 'none', label: '找不到，換個名字找找看' },
    { id: 'ready', label: '準備加入' },
    { id: 'listed', label: '已經在名單上，不會重複加入' },
    { id: 'wait', label: '還在找' },
  ] as const

  return (
    <div className="panel match" aria-label="找 DC 帳號">
      <div className="panel-head">
        <h3>找 DC 帳號</h3>
        <button className="icon-btn" aria-label="關閉" onClick={() => onClose([...of('ask'), ...of('none'), ...of('wait'), ...ready].map((r) => r.name))}>
          <X size={16} />
        </button>
      </div>
      <p className="muted small-text">
        名字完全一樣而且只有一位時會自動選好，其他請點選正確的帳號。沒有選的人不會加入。
      </p>
      {error ? (
        <p className="error small-text dc-status">
          {error}
          <button
            className="link-button"
            onClick={() => {
              setError('')
              setRound((n) => n + 1)
            }}
          >
            再試一次
          </button>
        </p>
      ) : (
        waiting > 0 && (
          <p className="small-text" role="status">
            正在找，還有 {waiting} 位…
          </p>
        )
      )}

      {sections.map((s) => {
        const list = of(s.id)
        if (!list.length) return null
        // 已在名單和還在找的只列名字
        if (s.id === 'listed' || s.id === 'wait')
          return (
            <section key={s.id}>
              <h4>
                {s.label}（{list.length}）
              </h4>
              <p className="muted small-text">{list.map((r) => r.name).join('、')}</p>
            </section>
          )
        return (
          <section key={s.id}>
            <h4>
              {s.label}（{list.length}）
            </h4>
            <ul>
              {list.map((r) => {
                const options = r.more ? r.options! : r.options!.slice(0, SHOWN)
                const picked = r.options!.find((o) => o.person.id === r.pick)
                // 選好的那位排在很後面時也要看得到
                const shown = picked && !options.includes(picked) ? [picked, ...options] : options
                return (
                  <li key={r.name}>
                    <strong>{r.name}</strong>
                    <div className="match-options">
                      {shown.map(({ person: p }) => (
                        <button
                          key={p.id}
                          className={`match-option ${r.pick === p.id ? 'on' : ''}`}
                          aria-pressed={r.pick === p.id}
                          onClick={() => patch(r.name, { pick: r.pick === p.id ? null : p.id })}
                        >
                          <Face name={p.name} url={p.avatar_url} size={24} />
                          <span>{p.name}</span>
                          {p.username && <small className="muted">@{p.username}</small>}
                          {listed.ids.has(p.id) && <small className="warn-text">已在名單</small>}
                          {twice.has(p.id) && r.pick === p.id && <small className="warn-text">重複選到</small>}
                          {r.pick === p.id && <Check size={13} />}
                        </button>
                      ))}
                      {r.options!.length > options.length && (
                        <button className="ghost small" onClick={() => patch(r.name, { more: true })}>
                          還有 {r.options!.length - options.length} 位
                        </button>
                      )}
                      <button
                        className={`match-option ${r.pick === NAME_ONLY ? 'on' : ''}`}
                        aria-pressed={r.pick === NAME_ONLY}
                        onClick={() => patch(r.name, { pick: r.pick === NAME_ONLY ? null : NAME_ONLY })}
                      >
                        先只記名字
                      </button>
                      {!r.pick && (
                        <form
                          className="match-search"
                          onSubmit={(e) => {
                            e.preventDefault()
                            void search(r)
                          }}
                        >
                          <input
                            aria-label={`用別的名字找 ${r.name}`}
                            placeholder="DC 名稱的開頭"
                            value={r.word}
                            onChange={(e) => patch(r.name, { word: e.target.value })}
                          />
                          <button className="ghost small" aria-label={`找 ${r.name}`}>
                            <Search size={14} />
                          </button>
                        </form>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}

      <div className="match-foot">
        <button disabled={busy || !ready.length} onClick={() => void add()}>
          <UserPlus size={15} /> 加入 {ready.length} 位
        </button>
        {of('ask').length + of('none').length > 0 && (
          <small className="muted">還有 {of('ask').length + of('none').length} 位沒確認，加入後會留在這裡</small>
        )}
      </div>
    </div>
  )
}
