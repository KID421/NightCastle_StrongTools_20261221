import { useCallback, useEffect, useMemo, useState } from 'react'
import { Download, Gift, Monitor, PackageCheck, Pencil, Plus, Trash2, Undo2, UserX, X } from 'lucide-react'
import { supabase, type Project, type Registration, type TicketType } from '../../lib/supabase'
import {
  currentPrize,
  drawRaffle,
  MAX_DRAW,
  nameStyles,
  useRaffle,
  wonCount,
  type NameStyle,
  type RafflePrize,
  type RaffleWinner,
} from '../../lib/raffle'
import { moveItem, useDragSort } from '../../lib/dragSort'
import { useRealtime } from '../../lib/realtime'
import { useUI } from '../../lib/ui'
import Drawer from '../../components/Drawer'
import CoverPicker from '../../components/CoverPicker'
import SortHandle from '../../components/SortHandle'
import Avatar from '../../components/Avatar'
import MemberPicker from '../../components/MemberPicker'
import MentionTextarea from '../../components/MentionTextarea'
import { useMembers } from '../../lib/members'
import { tokenize } from '../../lib/mentions'
import '../draw.css'

type Person = Pick<Registration, 'id' | 'name' | 'discord' | 'ticket_name' | 'checked_in_at'>
interface Named {
  id: string
  name: string
}
interface Guest extends Named {
  /** 平台成員（0044）；手打的名字沒有 */
  member_id?: string | null
}
interface Exclusion extends Named {
  registration_id: string
}

/** 輸入框內容 → 手打的名字與 @ 標記的成員 */
function parseNames(text: string) {
  const members = new Set<string>()
  let rest = ''
  for (const t of tokenize(text)) {
    if (t.type === 'mention') {
      members.add(t.id)
      rest += '\n' // 標記前後的文字是不同的名字
    } else if (t.type === 'br') rest += '\n'
    else rest += t.type === 'text' ? t.text : t.type === 'tag' ? `#${t.tag}` : t.url
  }
  const names = rest.split(/[\n,，、]/).map((n) => n.trim())
  return { names: [...new Set(names.filter(Boolean))], members: [...members] }
}

const time = (iso: string) =>
  new Date(iso).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false })

export default function DrawTab({ project, isAdmin }: { project: Project; isAdmin: boolean }) {
  const { toast, confirm } = useUI()
  const { data, error, reload, saveSettings } = useRaffle(project.id)
  const [tickets, setTickets] = useState<Pick<TicketType, 'id' | 'name'>[]>([])
  const [people, setPeople] = useState<Person[]>([])
  const [guests, setGuests] = useState<Guest[]>([])
  const [excluded, setExcluded] = useState<Exclusion[]>([])
  const [editing, setEditing] = useState<Partial<RafflePrize> | null>(null)
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [busy, setBusy] = useState(false)
  const [text, setText] = useState('')
  const [fieldKey, setFieldKey] = useState(0) // 換 key 清空輸入框
  const [picked, setPicked] = useState<string[]>([])
  const members = useMembers(true)
  const [query, setQuery] = useState('')

  const loadPeople = useCallback(async () => {
    const [t, r, g, x] = await Promise.all([
      supabase.from('ticket_types').select('id,name').eq('project_id', project.id).order('sort'),
      supabase
        .from('registrations')
        .select('id,name,discord,ticket_name,checked_in_at')
        .eq('project_id', project.id)
        .in('status', ['paid', 'free'])
        .order('name'),
      supabase.from('raffle_guests').select('*').eq('project_id', project.id).order('created_at'),
      supabase.from('raffle_exclusions').select('id,name,registration_id').eq('project_id', project.id).order('created_at'),
    ])
    setTickets(t.data ?? [])
    setPeople((r.data as Person[]) ?? [])
    setGuests((g.data as Guest[]) ?? [])
    setExcluded((x.data as Exclusion[]) ?? [])
  }, [project.id])
  useEffect(() => {
    void loadPeople()
  }, [loadPeople])
  useRealtime('registrations', loadPeople)
  useRealtime('raffle_guests', loadPeople)
  useRealtime('raffle_exclusions', loadPeople)

  const prizes = data?.prizes ?? []
  const sort = useDragSort<HTMLUListElement>(prizes.length, async (from, to) => {
    const next = moveItem(prizes, from, to)
    const res = await Promise.all(
      next.map((p, i) =>
        p.sort === i ? null : supabase.from('raffle_prizes').update({ sort: i }).eq('id', p.id),
      ),
    )
    const failed = res.find((r) => r?.error)
    if (failed?.error) toast(failed.error.message, 'error')
    void reload()
  })

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return []
    const out = new Set(excluded.map((x) => x.registration_id))
    return people.filter((p) => !out.has(p.id) && `${p.name} ${p.discord ?? ''}`.toLowerCase().includes(q)).slice(0, 8)
  }, [query, people, excluded])

  if (!data) {
    if (!error) return <div className="skeleton" style={{ height: 260 }} />
    return (
      <div className="empty-state">
        <strong>抽獎還沒辦法使用</strong>
        <p>請管理員先在 Supabase SQL Editor 執行 0037_raffle。</p>
        <small>{error}</small>
      </div>
    )
  }

  const { settings, winners, pool } = data
  const current = currentPrize(data)
  const checked = people.filter((p) => p.checked_in_at).length
  const total = prizes.reduce((s, p) => s + p.quantity, 0)
  const won = winners.filter((w) => w.status === 'won')
  const prizeName = (id: string) => prizes.find((p) => p.id === id)?.name ?? ''

  const refresh = () => {
    void reload()
    void loadPeople()
  }
  const run = async (op: PromiseLike<{ error: { message: string } | null }>, done?: string) => {
    const { error } = await op
    if (error) toast(error.message, 'error')
    else if (done) toast(done)
    refresh()
    return !error
  }
  const save = async (patch: Parameters<typeof saveSettings>[0]) => {
    const failed = await saveSettings(patch)
    if (failed) toast(failed, 'error')
  }

  const draw = async (p: RafflePrize, n: number) => {
    const ok = await confirm({
      title: `抽出「${p.name}」${n} 位？`,
      body: '開著的大螢幕會同步播放。結果會立刻存進中獎紀錄。',
      okLabel: '抽獎',
    })
    if (!ok) return
    setBusy(true)
    try {
      const rows = await drawRaffle(p.id, n)
      toast(`抽出 ${rows.map((r) => r.name).join('、')}`)
    } catch (e) {
      toast((e as Error).message, 'error')
    }
    setBusy(false)
    refresh()
  }

  const add = async (names: string[], members: string[]) => {
    const long = names.find((n) => [...n].length > 50)
    if (long) {
      toast(`「${[...long].slice(0, 12).join('')}…」太長，每個名字最多 50 字`, 'error')
      return false
    }
    const { data, error } = await supabase.rpc('raffle_add', {
      p_project: project.id,
      p_names: names,
      p_members: members,
    })
    refresh()
    if (error) {
      toast(error.code === 'PGRST202' ? '請管理員先在 Supabase 執行 0044_raffle_members' : error.message, 'error')
      return false
    }
    toast(data ? `已加入 ${data} 位` : '這些人都已經在名單上', data ? 'success' : 'info')
    return true
  }

  const addTyped = async () => {
    const { names, members } = parseNames(text)
    if (!names.length && !members.length) return
    if (await add(names, members)) {
      setText('')
      setFieldKey((k) => k + 1)
    }
  }

  const addPicked = async () => {
    if (await add([], picked)) setPicked([])
  }

  const clearGuests = async () => {
    const ok = await confirm({
      title: `移除加入的 ${guests.length} 位？`,
      body: '已經抽出的中獎紀錄會保留。',
      danger: true,
      okLabel: '移除',
    })
    if (ok) void run(supabase.from('raffle_guests').delete().eq('project_id', project.id), '已移除')
  }

  const reset = async () => {
    const ok = await confirm({
      title: `清空 ${winners.length} 筆中獎紀錄？`,
      body: '給彩排後使用。所有獎項會回到還沒抽的狀態，無法復原。',
      danger: true,
      okLabel: '清空',
    })
    if (ok) void run(supabase.rpc('raffle_reset', { p_project: project.id }), '已清空中獎紀錄')
  }

  const exportCsv = () => {
    // 名字開頭是 = + - @ 時加上 '，避免試算表當成公式執行
    const esc = (v: string) => `"${v.replace(/^[=+\-@\t]/, "'$&").replace(/"/g, '""')}"`
    const rows = [
      ['獎項', '暱稱', 'Discord', '抽出時間', '狀態', '領獎時間'],
      ...prizes.flatMap((p) =>
        winners
          .filter((w) => w.prize_id === p.id)
          .map((w) => [
            p.name,
            w.name,
            w.discord ?? '',
            new Date(w.drawn_at).toLocaleString('zh-TW', { hour12: false }),
            w.status === 'forfeited' ? '不在場' : w.claimed_at ? '已領獎' : '未領獎',
            w.claimed_at ? new Date(w.claimed_at).toLocaleString('zh-TW', { hour12: false }) : '',
          ]),
      ),
    ]
    const blob = new Blob(['\ufeff' + rows.map((r) => r.map(esc).join(',')).join('\n')], {
      type: 'text/csv;charset=utf-8',
    })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${project.name}_得獎名單.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const winnerActions = (w: RaffleWinner) =>
    w.status === 'forfeited' ? (
      <button
        className="ghost small"
        onClick={() => run(supabase.rpc('raffle_forfeit', { p_winner: w.id, p_undo: true }), `已恢復 ${w.name} 的中獎`)}
      >
        <Undo2 size={13} /> 恢復
      </button>
    ) : w.claimed_at ? (
      <>
        <span className="tag pos">已領獎 {time(w.claimed_at)}</span>
        <button
          className="icon-btn"
          title="取消領獎"
          aria-label={`取消 ${w.name} 的領獎`}
          onClick={() => run(supabase.rpc('raffle_claim', { p_winner: w.id, p_undo: true }))}
        >
          <Undo2 size={14} />
        </button>
      </>
    ) : (
      <>
        <button className="small" onClick={() => run(supabase.rpc('raffle_claim', { p_winner: w.id }))}>
          <PackageCheck size={14} /> 領獎
        </button>
        <button
          className="ghost small"
          onClick={() => run(supabase.rpc('raffle_forfeit', { p_winner: w.id }), '名額已釋出，可以再抽一次')}
        >
          不在場
        </button>
      </>
    )

  return (
    <div className="draw-tab">
      <div className="panel draw-bar">
        <div>
          <strong>{current ? `${pool.length} 人可以抽「${current.name}」` : `${pool.length} 人可以抽`}</strong>
          <p className="muted small-text">
            報到 {checked} 人・另外加入 {guests.length} 人・已抽出 {won.length} / {total} 份
          </p>
        </div>
        <a
          className="button-like"
          href={`${location.origin}${location.pathname}#/draw/${project.id}`}
          target="_blank"
          rel="noreferrer"
        >
          <Monitor size={15} /> 開啟大螢幕
        </a>
      </div>

      <div className="project-cols">
        <div className="project-col">
          <div className="panel">
            <div className="panel-head">
              <h3>獎項</h3>
              <button className="ghost small" onClick={() => setEditing({ quantity: 1 })}>
                <Plus size={14} /> 新增獎項
              </button>
            </div>
            {prizes.length === 0 && (
              <div className="empty-state small">還沒有獎項。依抽獎順序新增，通常從小獎開始。</div>
            )}
            <ul className="draw-rows" ref={sort.listRef}>
              {prizes.map((p, i) => {
                const left = Math.max(0, p.quantity - wonCount(winners, p.id))
                const n = Math.min(counts[p.id] ?? 1, left, MAX_DRAW)
                return (
                  <li key={p.id} data-sort-item className={sort.itemClass(i)}>
                    <SortHandle {...sort.handleProps(i)} />
                    <div className="grow">
                      <strong>{p.name}</strong> {p.id === current?.id && <span className="tag info">大螢幕上</span>}
                      <small className="muted">
                        {[p.sponsor, left ? `剩 ${left} / ${p.quantity} 份` : `${p.quantity} 份已抽完`]
                          .filter(Boolean)
                          .join('・')}
                      </small>
                    </div>
                    {left > 0 && (
                      <>
                        <input
                          type="number"
                          className="draw-amount"
                          aria-label={`${p.name}一次抽幾位`}
                          min={1}
                          max={Math.min(left, MAX_DRAW)}
                          value={n}
                          onChange={(e) => setCounts((c) => ({ ...c, [p.id]: Math.max(1, Number(e.target.value) || 1) }))}
                        />
                        <button className="small" disabled={busy} onClick={() => draw(p, n)}>
                          <Gift size={14} /> 抽獎
                        </button>
                      </>
                    )}
                    {p.id !== current?.id && (
                      <button className="ghost small" onClick={() => save({ current_prize: p.id })}>
                        放上大螢幕
                      </button>
                    )}
                    <button className="icon-btn" aria-label={`編輯${p.name}`} onClick={() => setEditing(p)}>
                      <Pencil size={14} />
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>

          <div className="panel">
            <div className="panel-head">
              <h3>抽獎名單</h3>
              <small className="muted">報到後自動加入</small>
            </div>
            {tickets.length > 1 && (
              <>
                <span className="prop-label">哪些票種可以抽（都不選＝全部）</span>
                <div className="chips">
                  {tickets.map((t) => {
                    const on = settings.ticket_ids.includes(t.id)
                    return (
                      <button
                        key={t.id}
                        className={`chip-btn ${on ? 'on' : ''}`}
                        aria-pressed={on}
                        onClick={() =>
                          save({
                            ticket_ids: on
                              ? settings.ticket_ids.filter((x) => x !== t.id)
                              : [...settings.ticket_ids, t.id],
                          })
                        }
                      >
                        {t.name}
                      </button>
                    )
                  })}
                </div>
              </>
            )}

            <label className="prop-label" htmlFor="draw-style">
              大螢幕怎麼顯示名字
            </label>
            <select
              id="draw-style"
              value={settings.name_style}
              onChange={(e) => save({ name_style: e.target.value as NameStyle })}
            >
              {nameStyles.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
            {settings.name_style === 'discord' && (
              <p className="muted small-text hint">沒有 Discord 名稱的人會顯示隱藏中間字的暱稱。</p>
            )}

            <label className="prop-label" htmlFor="draw-skip">
              不參加抽獎的人（主辦、工作人員）
            </label>
            <input
              id="draw-skip"
              type="search"
              placeholder="輸入暱稱或 Discord 搜尋報名者"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query.trim() && (
              <ul className="draw-rows">
                {matches.length === 0 && <li className="muted">找不到報名者</li>}
                {matches.map((p) => (
                  <li key={p.id}>
                    <div className="grow">
                      {p.name}
                      <small className="muted">{[p.discord, p.ticket_name].filter(Boolean).join('・')}</small>
                    </div>
                    <button
                      className="ghost small"
                      onClick={async () => {
                        const ok = await run(
                          supabase
                            .from('raffle_exclusions')
                            .insert({ project_id: project.id, registration_id: p.id, name: p.name }),
                          `${p.name} 不參加抽獎`,
                        )
                        if (ok) setQuery('')
                      }}
                    >
                      <UserX size={13} /> 不參加
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {excluded.length > 0 && (
              <div className="draw-chips">
                {excluded.map((x) => (
                  <span key={x.id} className="chip">
                    {x.name}
                    <button
                      className="icon-btn"
                      aria-label={`讓 ${x.name} 重新參加抽獎`}
                      onClick={() => run(supabase.from('raffle_exclusions').delete().eq('id', x.id))}
                    >
                      <X size={12} />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <span className="prop-label">從平台成員挑選加入</span>
            <div className="draw-pick">
              <MemberPicker
                members={members.filter((m) => !guests.some((g) => g.member_id === m.id))}
                value={picked}
                onChange={setPicked}
                placeholder="選擇成員"
                noun="成員"
                ranked={false}
              />
              <button className="small" disabled={!picked.length} onClick={addPicked}>
                <Plus size={14} /> 加入{picked.length > 0 && ` ${picked.length} 位`}
              </button>
            </div>

            <span className="prop-label">輸入名字，或用 @ 標記成員</span>
            <MentionTextarea
              key={fieldKey}
              members={members}
              value={text}
              onChange={setText}
              rows={3}
              placeholder="@ 標記成員；其他來賓一行一個名字，可以貼上整份名單"
            />
            <div className="row-left draw-add">
              <button className="small" disabled={!text.trim()} onClick={addTyped}>
                <Plus size={14} /> 加入名單
              </button>
              {guests.length > 0 && (
                <button className="ghost small danger" onClick={clearGuests}>
                  全部移除
                </button>
              )}
            </div>
            <p className="muted small-text hint">加入的人不用報到就能抽。如果同一個人也有報到，只算一次。</p>
            {guests.length > 0 && (
              <div className="draw-chips">
                {guests.map((g) => (
                  <span key={g.id} className="chip">
                    {g.member_id && <Avatar profile={members.find((m) => m.id === g.member_id)} size={18} />}
                    {members.find((m) => m.id === g.member_id)?.display_name ?? g.name}
                    <button
                      className="icon-btn"
                      aria-label={`移除 ${g.name}`}
                      onClick={() => run(supabase.from('raffle_guests').delete().eq('id', g.id))}
                    >
                      <X size={12} />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="project-col">
          <div className="panel">
            <div className="panel-head">
              <h3>中獎紀錄</h3>
              <div className="row-left">
                {winners.length > 0 && (
                  <button className="ghost small" onClick={exportCsv}>
                    <Download size={14} /> 匯出
                  </button>
                )}
                {isAdmin && winners.length > 0 && (
                  <button className="ghost small danger" onClick={reset}>
                    <Trash2 size={14} /> 清空
                  </button>
                )}
              </div>
            </div>
            {winners.length === 0 && (
              <div className="empty-state small">
                還沒抽出任何人。可以先彩排，管理員之後能清空紀錄。
              </div>
            )}
            <ul className="draw-rows">
              {[...winners].reverse().map((w) => (
                <li key={w.id} className={w.status === 'forfeited' ? 'gone' : ''}>
                  <div className="grow">
                    <strong>{w.name}</strong> {w.discord && <span className="muted">{w.discord}</span>}
                    <small className="muted">
                      {prizeName(w.prize_id)}・{time(w.drawn_at)}
                      {w.status === 'forfeited' && '・不在場'}
                    </small>
                  </div>
                  {winnerActions(w)}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {editing && (
        <PrizeDrawer
          prize={editing}
          project={project}
          drawn={editing.id ? wonCount(winners, editing.id) : 0}
          locked={winners.some((w) => w.prize_id === editing.id)}
          nextSort={Math.max(-1, ...prizes.map((p) => p.sort)) + 1}
          onClose={() => setEditing(null)}
          onSaved={(msg) => {
            setEditing(null)
            toast(msg)
            refresh()
          }}
        />
      )}
    </div>
  )
}

function PrizeDrawer({
  prize,
  project,
  drawn,
  locked,
  nextSort,
  onClose,
  onSaved,
}: {
  prize: Partial<RafflePrize>
  project: Project
  drawn: number
  /** 抽過的獎項不能刪除 */
  locked: boolean
  nextSort: number
  onClose: () => void
  onSaved: (msg: string) => void
}) {
  const { confirm } = useUI()
  const [id] = useState(() => prize.id ?? crypto.randomUUID())
  const [name, setName] = useState(prize.name ?? '')
  const [sponsor, setSponsor] = useState(prize.sponsor ?? '')
  const [quantity, setQuantity] = useState(String(prize.quantity ?? 1))
  const [repeat, setRepeat] = useState(prize.allow_repeat ?? false)
  const [photo, setPhoto] = useState<string | null>(prize.photo ?? null)
  const [error, setError] = useState<string | null>(null)

  const save = async () => {
    const n = Number(quantity)
    if (!name.trim()) return setError('請輸入獎項名稱')
    if (!Number.isInteger(n) || n < 1 || n > 500) return setError('數量要是 1 到 500 的整數')
    if (n < drawn) return setError(`已經抽出 ${drawn} 位，數量不能比這個少`)
    const row = { name: name.trim(), sponsor: sponsor.trim() || null, quantity: n, allow_repeat: repeat, photo }
    const { error } = prize.id
      ? await supabase.from('raffle_prizes').update(row).eq('id', prize.id)
      : await supabase.from('raffle_prizes').insert({ ...row, id, project_id: project.id, sort: nextSort })
    if (error) return setError(error.message)
    onSaved(prize.id ? '已更新獎項' : '已新增獎項')
  }

  const remove = async () => {
    const ok = await confirm({ title: `刪除獎項「${prize.name}」？`, danger: true, okLabel: '刪除' })
    if (!ok || !prize.id) return
    const { error } = await supabase.from('raffle_prizes').delete().eq('id', prize.id)
    if (error) return setError(error.code === '23503' ? '這個獎項已經抽出得獎人，不能刪除' : error.message)
    onSaved('已刪除獎項')
  }

  return (
    <Drawer
      title={prize.id ? '編輯獎項' : '新增獎項'}
      onClose={onClose}
      footer={
        <>
          {prize.id && !locked && (
            <button className="ghost danger" onClick={remove}>
              刪除
            </button>
          )}
          <span style={{ flex: 1 }} />
          <button className="ghost" onClick={onClose}>
            取消
          </button>
          <button onClick={save}>儲存</button>
        </>
      }
    >
      <div className="props">
        <label className="prop-label" htmlFor="prize-name">
          獎項名稱
        </label>
        <input
          id="prize-name"
          autoFocus
          maxLength={60}
          placeholder="例：Switch 2 主機"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <label className="prop-label" htmlFor="prize-quantity">
          數量
        </label>
        <input
          id="prize-quantity"
          type="number"
          min={Math.max(1, drawn)}
          max={500}
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
        />
        <label className="prop-label" htmlFor="prize-sponsor">
          贊助或說明
        </label>
        <input
          id="prize-sponsor"
          maxLength={60}
          placeholder="選填，例：Kevin 贊助"
          value={sponsor}
          onChange={(e) => setSponsor(e.target.value)}
        />
      </div>
      <div className="settings-row">
        <div className="settings-text">
          <strong>中過獎的人也能抽</strong>
          <small className="muted">加碼獎可以打開。平常每個人只會中一次</small>
        </div>
        <label className="switch">
          <input
            type="checkbox"
            aria-label="中過獎的人也能抽"
            checked={repeat}
            onChange={(e) => setRepeat(e.target.checked)}
          />
          <span />
        </label>
      </div>
      <span className="prop-label">獎品照片（大螢幕會顯示）</span>
      <CoverPicker value={photo} folder={`${project.id}/raffle/${id}`} onChange={setPhoto} label="上傳照片" />
      {error && <p className="error">{error}</p>}
    </Drawer>
  )
}
