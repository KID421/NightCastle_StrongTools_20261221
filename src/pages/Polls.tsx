import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CheckCircle2, Globe, Lock, Pin, Plus, Trash2, Vote, X } from 'lucide-react'
import { supabase, isStaff, type Profile } from '../lib/supabase'
import { useAuth } from '../auth/AuthProvider'
import { useRealtime } from '../lib/realtime'
import { useUI } from '../lib/ui'
import Drawer from '../components/Drawer'
import Avatar from '../components/Avatar'
import EmojiInput from '../components/EmojiInput'
import MentionInput from '../components/MentionInput'
import MentionText from '../components/MentionText'
import MentionTextarea from '../components/MentionTextarea'
import SortHandle from '../components/SortHandle'
import { moveItem, useDragSort } from '../lib/dragSort'

interface PollOption {
  id: string
  label: string
}
interface Poll {
  id: string
  title: string
  description: string | null
  options: PollOption[]
  multi: boolean
  max_choices: number | null
  anonymous: boolean
  show_results: 'always' | 'voted' | 'closed'
  audience: 'community' | 'staff'
  closes_at: string | null
  closed: boolean
  pinned: boolean
  /** 公開到官網（0030） */
  is_public?: boolean
  vote_count: number
  created_by: string | null
  created_at: string
  updated_at: string
}
interface Results {
  mine: string[]
  open: boolean
  visible: boolean
  total: number
  counts: Record<string, number> | null
  voters: Record<string, string[]> | null
}

const fmt = (iso: string) =>
  new Date(iso).toLocaleString('zh-TW', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
const isOpen = (p: Poll) => !p.closed && (!p.closes_at || new Date(p.closes_at).getTime() > Date.now())
/** 夥伴限定以外的投票才能公開 */
const isPublished = (p: Poll) => !!p.is_public && p.audience !== 'staff'
/** 官網現在看得到嗎：公開的投票結束 30 天後自動下架（規則同 0030 的 public_site） */
const onSite = (p: Poll) => {
  if (!isPublished(p)) return false
  if (isOpen(p)) return true
  const ends = [p.closes_at, p.closed ? p.updated_at : null].flatMap((t) => (t ? [new Date(t).getTime()] : []))
  return Math.min(...ends) > Date.now() - 30 * 86_400_000
}
const showLabel = { always: '隨時公開結果', voted: '投票後看得到結果', closed: '截止後才公布結果' }

/** 投票：夥伴發起，一般成員以上都能投 */
export default function Polls() {
  const { profile } = useAuth()
  const staff = isStaff(profile?.role)
  const { toast } = useUI()
  const [polls, setPolls] = useState<Poll[] | null>(null)
  const [results, setResults] = useState<Record<string, Results>>({})
  const [people, setPeople] = useState<Profile[]>([])
  const [editing, setEditing] = useState<Partial<Poll> | null>(null)
  const [params, setParams] = useSearchParams()
  const focus = params.get('open')

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('polls').select('*').order('created_at', { ascending: false })
    if (error) toast(`${error.message}（請先執行 0025 的 SQL）`, 'error')
    const list = (data as Poll[]) ?? []
    setPolls(list)
    const entries = await Promise.all(
      list.map(async (p) => [p.id, (await supabase.rpc('poll_results', { p_poll: p.id })).data as Results] as const),
    )
    setResults(Object.fromEntries(entries))
  }, [toast])
  useEffect(() => {
    void load()
    supabase
      .from('profiles')
      .select('id,display_name,avatar_url,role,created_at')
      .then(({ data }) => setPeople((data as Profile[]) ?? []))
  }, [load])
  useRealtime('polls', load)

  useEffect(() => {
    if (!focus || !polls) return
    document.getElementById(`poll-${focus}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    const t = setTimeout(() => setParams({}, { replace: true }), 2500)
    return () => clearTimeout(t)
  }, [focus, polls, setParams])

  const sorted = useMemo(
    () =>
      [...(polls ?? [])].sort(
        (a, b) =>
          Number(b.pinned) - Number(a.pinned) ||
          Number(isOpen(b)) - Number(isOpen(a)) ||
          b.created_at.localeCompare(a.created_at),
      ),
    [polls],
  )

  const publish = async (p: Poll) => {
    const next = !p.is_public
    const { data, error } = await supabase.from('polls').update({ is_public: next }).eq('id', p.id).select('id')
    if (error) {
      const missing = p.is_public === undefined
      return toast(missing ? '還不能公開：請先執行 0030_site_surveys_polls 的 SQL' : error.message, 'error')
    }
    if (!data?.length) return toast('沒有權限修改這個投票', 'error')
    setPolls((list) => list && list.map((x) => (x.id === p.id ? { ...x, is_public: next } : x)))
    toast(next ? '已公開，官網看得到這個投票了' : '已從官網移除')
  }
  const shown = (polls ?? []).filter(onSite).length

  return (
    <div className="polls-page">
      <div className="page-head">
        <div>
          <h1>投票</h1>
          <p className="muted">決定活動主題、時間、地點，或任何需要大家意見的事。</p>
        </div>
        {staff && (
          <button
            onClick={() =>
              setEditing({
                options: [
                  { id: 'a', label: '' },
                  { id: 'b', label: '' },
                ],
                multi: false,
                anonymous: false,
                show_results: 'voted',
                audience: 'community',
              })
            }
          >
            <Plus size={16} /> 發起投票
          </button>
        )}
      </div>

      {polls === null && <div className="skeleton" style={{ height: 200 }} />}
      {polls?.length === 0 && (
        <div className="empty-state">
          <Vote size={28} />
          <strong>還沒有投票</strong>
          {staff && <span>發起一個投票，大家會在通知鈴鐺收到提醒。</span>}
        </div>
      )}

      {staff && !!polls?.length && (
        <div className="panel poll-site-bar">
          <Globe size={18} />
          <span>
            {shown ? `官網目前顯示 ${shown} 個投票` : '官網目前沒有顯示任何投票'}
            <small className="muted">按投票右上角的「公開到官網」，訪客就看得到題目、選項與投票人數。</small>
          </span>
          <Link to="/site" className="ghost small button-like">
            看官網
          </Link>
        </div>
      )}

      <div className="poll-list">
        {sorted.map((p) => (
          <PollCard
            key={p.id}
            poll={p}
            res={results[p.id]}
            people={people}
            staff={staff}
            focus={focus === p.id}
            onVoted={(r) => setResults((x) => ({ ...x, [p.id]: r }))}
            onEdit={() => setEditing(p)}
            onPublish={() => publish(p)}
          />
        ))}
      </div>

      {editing && (
        <PollDrawer
          poll={editing}
          people={people}
          onClose={() => setEditing(null)}
          onSaved={(msg) => {
            setEditing(null)
            toast(msg)
            void load()
          }}
        />
      )}
    </div>
  )
}

function PollCard({
  poll: p,
  res,
  people,
  staff,
  focus,
  onVoted,
  onEdit,
  onPublish,
}: {
  poll: Poll
  res: Results | undefined
  people: Profile[]
  staff: boolean
  focus: boolean
  onVoted: (r: Results) => void
  onEdit: () => void
  onPublish: () => Promise<void>
}) {
  const { toast } = useUI()
  const open = isOpen(p)
  const [pick, setPick] = useState<string[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const mine = res?.mine ?? []
  const choice = pick ?? mine
  const voted = mine.length > 0
  const changed = pick !== null && JSON.stringify([...pick].sort()) !== JSON.stringify([...mine].sort())
  const total = res?.total ?? p.vote_count
  const max = Math.max(1, ...Object.values(res?.counts ?? {}))
  const winner = !open && res?.counts ? Object.entries(res.counts).sort((a, b) => b[1] - a[1])[0]?.[0] : null

  const toggle = (id: string) => {
    if (!open) return
    if (!p.multi) return setPick([id])
    const cur = choice.includes(id) ? choice.filter((x) => x !== id) : [...choice, id]
    if (p.max_choices && cur.length > p.max_choices) return toast(`最多選 ${p.max_choices} 項`, 'error')
    setPick(cur)
  }
  const submit = async (opts: string[]) => {
    setBusy(true)
    const { data, error } = await supabase.rpc('cast_vote', { p_poll: p.id, p_options: opts })
    setBusy(false)
    if (error) return toast(error.message, 'error')
    onVoted(data as Results)
    setPick(null)
    toast(opts.length ? (voted ? '已更新你的投票' : '已投票') : '已收回投票')
  }
  const nameOf = (id: string) => people.find((x) => x.id === id)

  return (
    <article id={`poll-${p.id}`} className={`panel poll-card ${focus ? 'focus' : ''}`}>
      <header className="poll-head">
        {p.pinned && <Pin size={14} className="accent" />}
        <span className={`tag ${open ? 'pos' : 'muted'}`}>{open ? '投票中' : '已截止'}</span>
        {p.audience === 'staff' && <span className="tag info">夥伴限定</span>}
        <span style={{ flex: 1 }} />
        {staff && p.audience !== 'staff' && (
          <button
            className={`ghost small poll-publish ${p.is_public ? 'on' : ''}`}
            aria-pressed={!!p.is_public}
            disabled={publishing}
            title={p.is_public ? '再按一次就從官網移除；投票結束 30 天後會自動下架' : '讓沒登入的訪客也看得到，不會顯示誰投了什麼'}
            onClick={async () => {
              setPublishing(true)
              await onPublish()
              setPublishing(false)
            }}
          >
            <Globe size={14} /> {p.is_public ? '已公開' : '公開到官網'}
          </button>
        )}
        {staff && (
          <button className="ghost small" onClick={onEdit}>
            管理
          </button>
        )}
      </header>
      <h3>{p.title}</h3>
      <small className="muted poll-meta">
        {p.multi ? (p.max_choices ? `可選 ${p.max_choices} 項` : '可複選') : '單選'}・{p.anonymous ? '匿名' : '記名'}・
        {showLabel[p.show_results]}
        {p.closes_at && `・${fmt(p.closes_at)} 截止`}
      </small>
      {p.description && <MentionText className="muted poll-desc" text={p.description} members={people} />}

      <div className="poll-options" role={p.multi ? 'group' : 'radiogroup'}>
        {p.options.map((o) => {
          const n = res?.counts?.[o.id] ?? 0
          const on = choice.includes(o.id)
          const who = res?.voters?.[o.id] ?? []
          return (
            <button
              key={o.id}
              type="button"
              role={p.multi ? 'checkbox' : 'radio'}
              aria-checked={on}
              className={`poll-option ${on ? 'on' : ''} ${winner === o.id && n > 0 ? 'win' : ''}`}
              disabled={!open || busy}
              onClick={() => toggle(o.id)}
            >
              {res?.visible && <span className="poll-fill" style={{ width: `${(n / max) * 100}%` }} />}
              <span className={`poll-mark ${p.multi ? 'box' : 'dot'}`}>{on && <CheckCircle2 size={14} />}</span>
              <span className="poll-label">
                <MentionText inline text={o.label} members={people} onTagClick={null} />
              </span>
              {res?.visible && (
                <span className="poll-count">
                  {who.length > 0 && (
                    <span className="poll-voters">
                      {who.slice(0, 5).map((id) => (
                        <Avatar key={id} profile={nameOf(id) ?? null} size={18} />
                      ))}
                      {who.length > 5 && <small className="muted">+{who.length - 5}</small>}
                    </span>
                  )}
                  {n} 票 <small className="muted">{total ? Math.round((n / total) * 100) : 0}%</small>
                </span>
              )}
            </button>
          )
        })}
      </div>

      <footer className="poll-foot">
        <span className="muted small-text">
          {total} 人投票
          {!res?.visible && (p.show_results === 'closed' ? '・截止後公布結果' : '・投票後就能看到結果')}
        </span>
        <span style={{ flex: 1 }} />
        {open ? (
          <>
            {voted && !changed && (
              <button className="ghost small" disabled={busy} onClick={() => submit([])}>
                收回
              </button>
            )}
            {(!voted || changed) && (
              <button className="small" disabled={busy || !choice.length} onClick={() => submit(choice)}>
                {voted ? '更新投票' : '投票'}
              </button>
            )}
          </>
        ) : (
          <span className="muted small-text">
            <Lock size={13} /> 投票已截止
          </span>
        )}
      </footer>
    </article>
  )
}

function PollDrawer({
  poll,
  people,
  onClose,
  onSaved,
}: {
  poll: Partial<Poll>
  people: Profile[]
  onClose: () => void
  onSaved: (msg: string) => void
}) {
  const { toast, confirm } = useUI()
  const [f, setF] = useState<Partial<Poll>>(poll)
  // 剛新增的選項：自動把游標放進去
  const [fresh, setFresh] = useState<string | null>(null)
  const hasVotes = (poll.vote_count ?? 0) > 0
  const opts = f.options ?? []
  const set = (patch: Partial<Poll>) => setF({ ...f, ...patch })
  // 看得到這個投票的人才能標記
  const members = people.filter((p) => p.role !== 'pending' && (f.audience !== 'staff' || isStaff(p.role)))
  const sort = useDragSort(opts.length, (from, to) => set({ options: moveItem(opts, from, to) }))
  const addOption = () => {
    const id = nextId()
    setFresh(id)
    set({ options: [...opts, { id, label: '' }] })
  }
  const nextId = () => {
    let i = opts.length
    const used = new Set(opts.map((o) => o.id))
    while (used.has(String.fromCharCode(97 + (i % 26)) + (i >= 26 ? i : ''))) i++
    return String.fromCharCode(97 + (i % 26)) + (i >= 26 ? i : '')
  }

  const save = async () => {
    const options = opts.map((o) => ({ ...o, label: o.label.trim() })).filter((o) => o.label)
    if (!f.title?.trim()) return toast('請填寫投票題目', 'error')
    if (options.length < 2) return toast('至少要有兩個選項', 'error')
    if (new Set(options.map((o) => o.label)).size !== options.length) return toast('有重複的選項', 'error')
    const row = {
      title: f.title.trim(),
      description: f.description?.trim() || null,
      options,
      multi: !!f.multi,
      max_choices: f.multi ? f.max_choices || null : null,
      anonymous: !!f.anonymous,
      show_results: f.show_results ?? 'voted',
      audience: f.audience ?? 'community',
      closes_at: f.closes_at || null,
      pinned: !!f.pinned,
      ...(f.is_public !== undefined && { is_public: f.is_public && f.audience !== 'staff' }),
    }
    const q = poll.id ? supabase.from('polls').update(row).eq('id', poll.id) : supabase.from('polls').insert(row)
    const { error } = await q
    if (error) return toast(error.message, 'error')
    onSaved(poll.id ? '已更新投票' : '已發起投票，成員會收到通知')
  }
  const closeNow = async () => {
    const { error } = await supabase.from('polls').update({ closed: !poll.closed }).eq('id', poll.id!)
    if (error) return toast(error.message, 'error')
    onSaved(poll.closed ? '已重新開放投票' : '已結束投票')
  }
  const del = async () => {
    const ok = await confirm({
      title: `刪除「${poll.title}」？`,
      body: '所有票也會一起刪除。',
      danger: true,
      okLabel: '刪除',
    })
    if (!ok) return
    const { error } = await supabase.from('polls').delete().eq('id', poll.id!)
    if (error) return toast(error.message, 'error')
    onSaved('已刪除投票')
  }
  const toLocal = (iso: string | null | undefined) => {
    if (!iso) return ''
    const d = new Date(iso)
    const p = (n: number) => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
  }

  return (
    <Drawer
      title={poll.id ? '管理投票' : '發起投票'}
      onClose={onClose}
      footer={
        <div className="row-left wrap">
          <button onClick={save}>{poll.id ? '儲存' : '發起投票'}</button>
          {poll.id && (
            <button className="ghost" onClick={closeNow}>
              {poll.closed ? '重新開放' : '立即結束'}
            </button>
          )}
          <span style={{ flex: 1 }} />
          {poll.id && (
            <button className="ghost danger" onClick={del}>
              <Trash2 size={14} /> 刪除
            </button>
          )}
        </div>
      }
    >
      <div className="props poll-form">
        <span className="prop-label">題目</span>
        <EmojiInput
          autoFocus
          maxLength={200}
          placeholder="例：尾牙想辦在哪一天？"
          value={f.title ?? ''}
          onValue={(title) => set({ title })}
        />
        <span className="prop-label">說明</span>
        <MentionTextarea
          rows={2}
          members={members}
          value={f.description ?? ''}
          onChange={(description) => setF((x) => ({ ...x, description }))}
        />
        <span className="prop-label">選項</span>
        <div className="poll-opt-edit" ref={sort.listRef}>
          {hasVotes && <small className="warn">已經有人投票：可以改文字或新增選項，刪除選項會讓那些票消失。</small>}
          {opts.map((o, i) => (
            <div key={o.id} data-sort-item className={`q-option ${sort.itemClass(i)}`}>
              <SortHandle size={14} {...sort.handleProps(i)} />
              <MentionInput
                className="grow"
                members={members}
                placeholder={`選項 ${i + 1}`}
                value={o.label}
                autoFocus={fresh === o.id}
                onChange={(label) =>
                  setF((x) => ({
                    ...x,
                    options: (x.options ?? []).map((y) => (y.id === o.id ? { ...y, label } : y)),
                  }))
                }
                onEnter={addOption}
              />
              <button
                className="icon-btn"
                aria-label="刪除選項"
                disabled={opts.length <= 2}
                onClick={() => set({ options: opts.filter((x) => x.id !== o.id) })}
              >
                <X size={14} />
              </button>
            </div>
          ))}
          <button className="ghost small" onClick={addOption}>
            <Plus size={14} /> 新增選項
          </button>
        </div>
        <span className="prop-label">方式</span>
        <div className="row-left wrap">
          <label className="check">
            <input type="checkbox" checked={!!f.multi} onChange={(e) => set({ multi: e.target.checked })} />
            可複選
          </label>
          {f.multi && (
            <label className="check">
              最多
              <input
                className="tiny-input"
                inputMode="numeric"
                placeholder="不限"
                value={f.max_choices ?? ''}
                onChange={(e) => set({ max_choices: Number(e.target.value.replace(/\D/g, '')) || null })}
              />
              項
            </label>
          )}
          <label className="check">
            <input
              type="checkbox"
              checked={!!f.anonymous}
              disabled={hasVotes}
              onChange={(e) => set({ anonymous: e.target.checked })}
            />
            匿名投票
          </label>
          <label className="check">
            <input type="checkbox" checked={!!f.pinned} onChange={(e) => set({ pinned: e.target.checked })} />
            置頂
          </label>
        </div>
        <span className="prop-label">結果</span>
        <select
          value={f.show_results ?? 'voted'}
          onChange={(e) => set({ show_results: e.target.value as Poll['show_results'] })}
        >
          {(Object.keys(showLabel) as Poll['show_results'][]).map((k) => (
            <option key={k} value={k}>
              {showLabel[k]}
            </option>
          ))}
        </select>
        <span className="prop-label">誰可以投</span>
        <select
          value={f.audience ?? 'community'}
          onChange={(e) => set({ audience: e.target.value as Poll['audience'] })}
        >
          <option value="community">所有成員（含一般成員）</option>
          <option value="staff">只有夥伴</option>
        </select>
        {f.audience !== 'staff' && (
          <>
            <span className="prop-label">官網</span>
            <div>
              <label className="check">
                <input
                  type="checkbox"
                  checked={!!f.is_public}
                  onChange={(e) => set({ is_public: e.target.checked })}
                />
                公開到官網
              </label>
              <small className="muted">
                訪客看得到題目、選項和投票人數，登入後才能投票；票數依上面的公布設定，不會顯示誰投了什麼。
              </small>
            </div>
          </>
        )}
        <span className="prop-label">截止時間</span>
        <input
          type="datetime-local"
          value={toLocal(f.closes_at)}
          onChange={(e) => set({ closes_at: e.target.value ? new Date(e.target.value).toISOString() : null })}
        />
        {!poll.id && <small className="muted">夥伴（含管理員）隨時都看得到結果；一般成員依上面的設定。</small>}
      </div>
    </Drawer>
  )
}
