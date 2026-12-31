import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { Copy, Crown, Grid3x3, MapPin, Plus, Search, Shuffle, Trash2, UserPlus, X } from 'lucide-react'
import type { Profile, Project, Registration } from '../../lib/supabase'
import {
  addGuests, applySeats, autoSeat, chair, deleteTables, floorBottom, gridLayout, loadSeating, moveSeat, nextNames,
  patchTable, pickLeaders, placementsOf, realTables, removeGuest, saveTables, seatingText, seatPeople, setLeader, tableShape,
  withPlacements, type SeatMode, type SeatPerson, type SeatRow, type SeatShape, type SeatTable,
} from '../../lib/seating'
import { isExpired } from '../../lib/registration'
import { splitNames } from '../../lib/invites'
import { useRealtime } from '../../lib/realtime'
import { useUI } from '../../lib/ui'

const shapes: { id: Exclude<SeatShape, 'mark'>; label: string }[] = [
  { id: 'rect', label: '長桌（橫）' },
  { id: 'tall', label: '長桌（直）' },
  { id: 'round', label: '圓桌' },
]
const MAX_TABLES = 60
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, Math.round(n) || min))

/** 活動的座位安排：桌椅平面圖、自動排位、桌長（0083） */
export default function SeatingTab({ project, members }: { project: Project; members: Profile[] }) {
  const { toast, confirm } = useUI()
  const [data, setData] = useState<{ tables: SeatTable[]; rows: SeatRow[]; regs: Registration[] } | null>(null)
  const [error, setError] = useState('')
  const [mode, setMode] = useState<'seat' | 'floor'>('seat')
  const [picked, setPicked] = useState<string | null>(null)
  const [openTable, setOpenTable] = useState<string | null>(null)
  const [seatMode, setSeatMode] = useState<SeatMode>('mix')
  const [plan, setPlan] = useState<{ count: number; seats: number; shape: SeatShape } | null>(null)
  const [guests, setGuests] = useState('')
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(
    () =>
      loadSeating(project.id).then(
        (d) => {
          setData(d)
          setError('')
        },
        (e: Error) => setError(e.message),
      ),
    [project.id],
  )
  useEffect(() => {
    void load()
  }, [load])
  useRealtime('seat_tables', load)
  useRealtime('seat_people', load)
  useRealtime('registrations', load)

  const tables = useMemo(() => data?.tables ?? [], [data])
  const people = useMemo(
    () => (data ? seatPeople(data.regs, data.rows, new Map(members.map((m) => [m.id, m.role])), isExpired) : []),
    [data, members],
  )

  if (error) return <div className="empty-state">{error}</div>
  if (!data) return <div className="skeleton" style={{ height: 260 }} />

  const real = realTables(tables)
  const chairs = real.reduce((s, t) => s + t.seats, 0)
  const waiting = people.filter((p) => !p.tableId)
  const seated = people.length - waiting.length
  const me = people.find((p) => p.ref === picked)
  const editing = mode === 'floor' ? tables.find((t) => t.id === openTable) : undefined
  const selects = (project.reg_questions ?? []).filter((x) => x.type === 'select')
  const tableName = (id: string | null) => tables.find((t) => t.id === id)?.name ?? ''

  // 模擬用的數字：還沒改過時跟著目前的桌子，沒有桌子就照人數建議
  const perTable = plan?.seats ?? mostCommon(real.map((t) => t.seats)) ?? 6
  const need = Math.max(1, Math.ceil(people.length / perTable))
  const sim = { count: plan?.count ?? (real.length || need), seats: perTable, shape: plan?.shape ?? mostCommon(real.map((t) => t.shape)) ?? 'rect' }
  // 沒在模擬時算目前真正的椅子，各桌的椅子數可以不一樣
  const simulating = Boolean(plan) || !real.length
  const simChairs = simulating ? sim.count * sim.seats : chairs
  const simSpare = simChairs - people.length
  const simChanged = simulating && (sim.count !== real.length || real.some((t) => t.seats !== sim.seats || t.shape !== sim.shape))

  /** 執行一個動作，完成後重新載入；失敗時顯示原因 */
  const act = async (fn: () => Promise<unknown>, done?: string | (() => void)) => {
    setBusy(true)
    try {
      await fn()
      if (typeof done === 'string') toast(done)
      else done?.()
    } catch (e) {
      toast((e as Error).message, 'error')
    }
    await load()
    setBusy(false)
  }
  /** 把座位還原成現在這個樣子（給「復原」按鈕用） */
  const undoSeats = () => {
    const before = placementsOf(people)
    return { label: '復原', run: () => void act(() => applySeats(project.id, before, true), '已復原座位') }
  }

  const applyPlan = async () => {
    const keep = real.slice(0, sim.count)
    const gone = real.slice(sim.count).map((t) => t.id)
    const reshaped = keep.some((t) => t.seats !== sim.seats || t.shape !== sim.shape)
    const losing = people.filter((p) => p.tableId && (gone.includes(p.tableId) || p.seat! > sim.seats)).length
    if (
      losing &&
      !(await confirm({
        title: `改成 ${sim.count} 桌、每桌 ${sim.seats} 張椅子？`,
        body: `有 ${losing} 位的椅子會被收掉，要重新安排座位。`,
        okLabel: '套用',
      }))
    )
      return
    const lastSort = Math.max(0, ...tables.map((t) => t.sort))
    const added: SeatTable[] = nextNames(tables, Math.max(0, sim.count - keep.length)).map((name, i) => ({
      id: crypto.randomUUID(), project_id: project.id, name, shape: sim.shape, seats: sim.seats, x: 0, y: 0, sort: lastSort + i + 1,
    }))
    const next = [...keep.map((t) => ({ ...t, shape: sim.shape, seats: sim.seats })), ...added]
    // 桌子大小變了就整個重排；只是多幾桌時，原本擺好的位置不動
    const moving = reshaped ? next : added
    const marks = tables.filter((t) => t.shape === 'mark')
    const top = reshaped ? (marks.length ? 60 : 0) : floorBottom(tables)
    if (moving.length) gridLayout(moving, top).forEach((pos, i) => Object.assign(moving[i], pos))
    const rows = [...next, ...(reshaped ? markRow(marks) : [])]
    await act(async () => {
      await saveTables(rows)
      if (gone.length) await deleteTables(gone)
      setPlan(null)
    }, `已排成 ${sim.count} 桌，共 ${sim.count * sim.seats} 張椅子`)
  }

  const tidy = () => {
    const marks = tables.filter((t) => t.shape === 'mark')
    const pos = gridLayout(real, marks.length ? 60 : 0)
    void act(
      () => saveTables([...real.map((t, i) => ({ ...t, ...pos[i] })), ...markRow(marks)]),
      () => toast('已把桌子排整齊', 'success', { label: '復原', run: () => void act(() => saveTables(tables), '已復原桌子位置') }),
    )
  }

  const addOne = (mark: boolean) => {
    const base = { shape: mark ? 'mark' : sim.shape, seats: mark ? 0 : sim.seats } as const
    const pos = gridLayout([base], floorBottom(tables))[0]
    const t: SeatTable = {
      id: crypto.randomUUID(), project_id: project.id, name: mark ? '入口' : nextNames(tables, 1)[0], ...base, ...pos,
      sort: Math.max(0, ...tables.map((x) => x.sort)) + 1,
    }
    void act(() => saveTables([t]), () => setOpenTable(t.id))
  }

  const auto = async (all: boolean) => {
    if (
      all &&
      seated > 0 &&
      !(await confirm({ title: '全部重新排位？', body: `已經坐好的 ${seated} 位和桌長都會重排，排完可以按「復原」。`, okLabel: '全部重排' }))
    )
      return
    const from = all ? people.map((p) => ({ ...p, tableId: null, seat: null, leader: false })) : people
    const seats = autoSeat(tables, from, seatMode)
    const after = withPlacements(from, seats)
    const leaders = new Set(pickLeaders(tables, after).map((r) => r.ref))
    const rows = placementsOf(after)
      .filter((r) => all || leaders.has(r.ref) || seats.some((s) => s.ref === r.ref))
      .map((r) => ({ ...r, leader: r.leader || leaders.has(r.ref) }))
    const left = after.filter((p) => !p.tableId).length
    const undo = undoSeats()
    setPicked(null)
    await act(
      () => applySeats(project.id, rows, all),
      () => toast(left ? `椅子不夠，還有 ${left} 位沒有座位` : `已排好 ${seats.length} 位`, left ? 'info' : 'success', undo),
    )
  }

  const chooseLeaders = () => {
    const rows = pickLeaders(tables, people)
    if (!rows.length) return toast('每桌都有桌長了', 'info')
    const undo = undoSeats()
    void act(() => applySeats(project.id, rows, false), () => toast(`已選好 ${rows.length} 桌的桌長`, 'success', undo))
  }

  const clear = () => {
    const undo = undoSeats()
    setPicked(null)
    void act(() => applySeats(project.id, [], true), () => toast('已清空座位', 'success', undo))
  }

  const sit = (ref: string, table: string, seat: number) => {
    setPicked(null)
    const p = people.find((x) => x.ref === ref)
    if (!p || busy || (p.tableId === table && p.seat === seat)) return
    void act(() => moveSeat(project.id, ref, table, seat))
  }
  const leave = (ref: string) => {
    setPicked(null)
    if (people.find((p) => p.ref === ref)?.tableId) void act(() => moveSeat(project.id, ref, null, null))
  }
  const clickSeat = (t: SeatTable, seat: number, who?: SeatPerson) => {
    if (picked && picked !== who?.ref) sit(picked, t.id, seat)
    else setPicked(who && picked !== who.ref ? who.ref : null)
  }
  const clickTable = (t: SeatTable) => {
    if (!picked || t.shape === 'mark') return
    if (me?.tableId === t.id) return
    const taken = people.filter((p) => p.tableId === t.id).map((p) => p.seat)
    const free = Array.from({ length: t.seats }, (_, i) => i + 1).find((s) => !taken.includes(s))
    if (free) sit(picked, t.id, free)
    else toast(`${t.name}坐滿了，點其中一位可以交換`, 'info')
  }

  const addNames = () => {
    const names = splitNames(guests)
    if (!names.length) return
    void act(() => addGuests(project.id, names), () => {
      toast(`已加入 ${names.length} 位`)
      setGuests('')
    })
  }

  const copyText = async () => {
    try {
      await navigator.clipboard.writeText(seatingText(project.name, tables, people))
      toast('已複製座位表，可以貼到 Discord')
    } catch {
      toast('瀏覽器不允許複製', 'error')
    }
  }

  const query = q.trim().toLowerCase()
  const listed = query ? people.filter((p) => p.name.toLowerCase().includes(query)) : waiting

  return (
    <div className="seating">
      <div className="panel seat-plan">
        <div className="seat-plan-form">
          <Stepper label="桌數" value={sim.count} min={1} max={MAX_TABLES} onChange={(count) => setPlan({ ...sim, count })} />
          <Stepper label="每桌椅子" value={sim.seats} min={1} max={30} onChange={(seats) => setPlan({ ...sim, seats })} />
          <label className="seat-field">
            <small>桌型</small>
            <select value={sim.shape} onChange={(e) => setPlan({ ...sim, shape: e.target.value as SeatShape })}>
              {shapes.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <button disabled={busy || !simChanged} onClick={() => void applyPlan()}>
            {real.length ? '套用到平面圖' : '產生平面圖'}
          </button>
        </div>
        <p className="seat-verdict">
          {simulating ? `${sim.count} 桌 × ${sim.seats} 張＝` : `目前 ${real.length} 桌，共 `}
          <strong>{simChairs}</strong> 張椅子，要入座 <strong>{people.length}</strong> 位，
          <strong className={simSpare < 0 ? 'neg' : 'pos'}>{simSpare < 0 ? `還差 ${-simSpare} 張` : `多 ${simSpare} 張空位`}</strong>
          {people.length > 0 && need !== sim.count && need <= MAX_TABLES && (
            <button className="ghost small" onClick={() => setPlan({ ...sim, count: need })}>
              剛好坐下要 {need} 桌
            </button>
          )}
        </p>
      </div>

      {real.length > 0 && (
        <div className="seat-tools">
          <div className="seg" role="group" aria-label="操作模式">
            <button className={mode === 'seat' ? 'on' : ''} aria-pressed={mode === 'seat'} onClick={() => setMode('seat')}>
              排座位
            </button>
            <button
              className={mode === 'floor' ? 'on' : ''}
              aria-pressed={mode === 'floor'}
              onClick={() => {
                setMode('floor')
                setPicked(null)
              }}
            >
              擺桌子
            </button>
          </div>
          {mode === 'seat' ? (
            <>
              <select aria-label="排位方式" value={seatMode} onChange={(e) => setSeatMode(e.target.value as SeatMode)}>
                <option value="mix">隨機打散，夥伴分散各桌</option>
                <option value="order">依報名先後</option>
                {selects.map((x) => (
                  <option key={x.id} value={`q:${x.id}`}>
                    「{x.label}」相同的坐一起
                  </option>
                ))}
              </select>
              <button className="small" disabled={busy || !waiting.length} onClick={() => void auto(false)}>
                <Shuffle size={14} /> 自動排位{waiting.length > 0 && `（${waiting.length} 位）`}
              </button>
              {seated > 0 && (
                <>
                  <button className="ghost small" disabled={busy} onClick={() => void auto(true)}>
                    全部重排
                  </button>
                  <button className="ghost small" disabled={busy} onClick={chooseLeaders}>
                    <Crown size={14} /> 補齊桌長
                  </button>
                  <button className="ghost small" disabled={busy} onClick={clear}>
                    清空座位
                  </button>
                  <button className="ghost small" onClick={() => void copyText()}>
                    <Copy size={14} /> 複製座位表
                  </button>
                </>
              )}
            </>
          ) : (
            <>
              <button className="ghost small" disabled={busy || real.length >= MAX_TABLES} onClick={() => addOne(false)}>
                <Plus size={14} /> 加一桌
              </button>
              <button className="ghost small" disabled={busy} onClick={() => addOne(true)}>
                <MapPin size={14} /> 加標示
              </button>
              <button className="ghost small" disabled={busy} onClick={tidy}>
                <Grid3x3 size={14} /> 排整齊
              </button>
              <span className="muted small-text">拖曳桌子改位置，點桌子改名稱和椅子</span>
            </>
          )}
        </div>
      )}

      {editing && (
        <TableEditor
          key={editing.id}
          table={editing}
          seated={people.filter((p) => p.tableId === editing.id)}
          onSave={(patch) => void act(() => patchTable(editing.id, patch))}
          onDelete={async () => {
            const n = people.filter((p) => p.tableId === editing.id).length
            if (n && !(await confirm({ title: `刪除「${editing.name}」？`, body: `坐在這桌的 ${n} 位會回到還沒排。`, danger: true, okLabel: '刪除' }))) return
            setOpenTable(null)
            void act(() => deleteTables([editing.id]), `已刪除「${editing.name}」`)
          }}
          onClose={() => setOpenTable(null)}
        />
      )}

      {me && (
        <div className="seat-picked" role="status">
          <div>
            <strong>{me.name}</strong>
            <span className="muted">
              {me.tableId ? `${tableName(me.tableId)}${me.leader ? '桌長' : ''}・` : ''}
              {(project.reg_questions ?? []).map((x) => me.answers[x.id]).filter(Boolean).join('・') || (me.guest ? '手動加入' : '')}
              {me.unpaid && '・待確認收款'}
            </span>
            {real.length > 0 && <small className="muted">點空椅子入座，點有人的椅子就交換</small>}
          </div>
          {me.tableId && (
            <>
              <button className="small" disabled={busy} onClick={() => void act(() => setLeader(project.id, me.ref, !me.leader))}>
                <Crown size={14} /> {me.leader ? '取消桌長' : '設為桌長'}
              </button>
              <button className="ghost small" disabled={busy} onClick={() => leave(me.ref)}>
                離開座位
              </button>
            </>
          )}
          {me.guest && (
            <button
              className="ghost small danger"
              disabled={busy}
              onClick={() => {
                setPicked(null)
                void act(() => removeGuest(me.ref), `已移除「${me.name}」`)
              }}
            >
              <Trash2 size={14} /> 移除
            </button>
          )}
          <button className="icon-btn" aria-label="取消選取" onClick={() => setPicked(null)}>
            <X size={16} />
          </button>
        </div>
      )}

      <div className="seat-cols">
        {real.length === 0 ? (
          <div className="empty-state">設定桌數和每桌椅子，按「產生平面圖」就能開始排座位</div>
        ) : (
          <Floor
            tables={tables}
            people={people}
            mode={mode}
            picked={picked}
            openTable={openTable}
            onSeat={clickSeat}
            onDropSeat={sit}
            onTable={(t) => (mode === 'floor' ? setOpenTable(t.id) : clickTable(t))}
            onMoved={(t, x, y) => {
              setData((d) => d && { ...d, tables: d.tables.map((o) => (o.id === t.id ? { ...o, x, y } : o)) })
              void act(() => patchTable(t.id, { x, y }))
            }}
          />
        )}

        <aside
          className="panel seat-list"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            leave(e.dataTransfer.getData('text/plain'))
          }}
        >
          <div className="panel-head">
            <h3>{query ? '搜尋結果' : `還沒排 ${waiting.length} 位`}</h3>
            <small className="muted">
              已入座 {seated}/{people.length}
              {real.length > 0 && `・椅子 ${chairs}`}
            </small>
          </div>
          <label className="search">
            <Search size={14} />
            <input placeholder="找人坐在哪" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          <ul>
            {listed.map((p) => (
              <li key={p.ref}>
                <button
                  className={`seat-chip ${picked === p.ref ? 'on' : ''} ${p.unpaid ? 'unpaid' : ''}`}
                  aria-pressed={picked === p.ref}
                  title={p.unpaid ? '待確認收款' : undefined}
                  draggable
                  onDragStart={(e) => e.dataTransfer.setData('text/plain', p.ref)}
                  onClick={() => setPicked(picked === p.ref ? null : p.ref)}
                >
                  <span>{p.name}</span>
                  {p.tableId && <small className="muted">{tableName(p.tableId)}</small>}
                </button>
              </li>
            ))}
          </ul>
          {!listed.length && (
            <p className="muted small-text">{query ? '沒有這個人' : people.length ? '大家都有座位了' : '還沒有人報名，可以先手動加入名字'}</p>
          )}
          <form
            className="seat-guest"
            onSubmit={(e) => {
              e.preventDefault()
              addNames()
            }}
          >
            <input aria-label="手動加入的名字" placeholder="加入沒報名的人" value={guests} onChange={(e) => setGuests(e.target.value)} />
            <button className="ghost small" aria-label="加入" disabled={busy || !guests.trim()}>
              <UserPlus size={15} />
            </button>
          </form>
        </aside>
      </div>
    </div>
  )
}

function mostCommon<T>(list: T[]): T | undefined {
  const n = new Map<T, number>()
  for (const v of list) n.set(v, (n.get(v) ?? 0) + 1)
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0]
}

/** 場地標示排在平面圖最上面一排 */
const markRow = (marks: SeatTable[]) => marks.map((m, i) => ({ ...m, x: 80 + i * 130, y: 34 }))

function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  // 打字途中允許空白，離開欄位才補回數字
  const [text, setText] = useState<string | null>(null)
  return (
    <label className="seat-field">
      <small>{label}</small>
      <span className="seat-stepper">
        <button type="button" className="ghost" aria-label={`${label}減一`} disabled={value <= min} onClick={() => onChange(value - 1)}>
          −
        </button>
        <input
          type="number"
          inputMode="numeric"
          aria-label={label}
          min={min}
          max={max}
          value={text ?? value}
          onChange={(e) => {
            setText(e.target.value)
            if (e.target.value) onChange(clamp(Number(e.target.value), min, max))
          }}
          onBlur={() => setText(null)}
        />
        <button type="button" className="ghost" aria-label={`${label}加一`} disabled={value >= max} onClick={() => onChange(value + 1)}>
          ＋
        </button>
      </span>
    </label>
  )
}

function TableEditor({
  table,
  seated,
  onSave,
  onDelete,
  onClose,
}: {
  table: SeatTable
  seated: SeatPerson[]
  onSave: (patch: Partial<SeatTable>) => void
  onDelete: () => void
  onClose: () => void
}) {
  const [name, setName] = useState(table.name)
  const [seats, setSeats] = useState(table.seats)
  const [shape, setShape] = useState(table.shape)
  const mark = table.shape === 'mark'
  const losing = seated.filter((p) => p.seat! > seats).length
  const dirty = name.trim() !== table.name || seats !== table.seats || shape !== table.shape
  return (
    <form
      className="seat-picked"
      onSubmit={(e) => {
        e.preventDefault()
        if (name.trim() && dirty) onSave({ name: name.trim(), seats, shape })
      }}
    >
      <label className="seat-field">
        <small>{mark ? '標示文字' : '桌名'}</small>
        <input maxLength={20} value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      {!mark && (
        <>
          <Stepper label="椅子" value={seats} min={1} max={30} onChange={setSeats} />
          <label className="seat-field">
            <small>桌型</small>
            <select value={shape} onChange={(e) => setShape(e.target.value as SeatShape)}>
              {shapes.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      <button className="small" disabled={!dirty || !name.trim()}>
        儲存
      </button>
      <button type="button" className="ghost small danger" onClick={onDelete}>
        <Trash2 size={14} /> 刪除
      </button>
      {losing > 0 && <small className="warn-text">少了椅子，有 {losing} 位會回到還沒排</small>}
      <button type="button" className="icon-btn seat-close" aria-label="關閉" onClick={onClose}>
        <X size={16} />
      </button>
    </form>
  )
}

/** 餐廳平面圖。桌子以中心座標擺放，畫面不夠寬時整張縮小 */
function Floor({
  tables,
  people,
  mode,
  picked,
  openTable,
  onSeat,
  onDropSeat,
  onTable,
  onMoved,
}: {
  tables: SeatTable[]
  people: SeatPerson[]
  mode: 'seat' | 'floor'
  picked: string | null
  openTable: string | null
  onSeat: (t: SeatTable, seat: number, who?: SeatPerson) => void
  onDropSeat: (ref: string, table: string, seat: number) => void
  onTable: (t: SeatTable) => void
  onMoved: (t: SeatTable, x: number, y: number) => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [drag, setDrag] = useState<{ id: string; x: number; y: number } | null>(null)
  const start = useRef<{ px: number; py: number; x: number; y: number; moved: boolean } | null>(null)

  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // 選了人就捲到他的座位
  useEffect(() => {
    if (picked) box.current?.querySelector('.seat.picked')?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' })
  }, [picked])

  // 擺桌子時右邊和下面多留空間，才有地方可以拖過去
  const room = mode === 'floor' ? 160 : 22
  const w = Math.max(...tables.map((t) => t.x + tableShape(t).outerW / 2)) + room
  const h = Math.max(...tables.map((t) => t.y + tableShape(t).outerH / 2)) + room
  const scale = Math.max(width < 640 ? 0.85 : 0.6, Math.min(1, (width || w) / w))
  const fullW = Math.max(w, width / scale)

  const down = (e: PointerEvent<HTMLElement>, t: SeatTable) => {
    if (mode !== 'floor' || e.button) return
    e.currentTarget.setPointerCapture(e.pointerId)
    start.current = { px: e.clientX, py: e.clientY, x: t.x, y: t.y, moved: false }
  }
  const move = (e: PointerEvent, t: SeatTable) => {
    const s = start.current
    if (!s) return
    const dx = (e.clientX - s.px) / scale
    const dy = (e.clientY - s.py) / scale
    if (!s.moved && Math.hypot(dx, dy) < 5) return
    s.moved = true
    const o = tableShape(t)
    // 對齊 10 的倍數，桌子比較容易排成一直線
    const snap = (v: number, half: number, max: number) => Math.round(Math.max(half + 6, Math.min(max - half - 6, v)) / 10) * 10
    setDrag({ id: t.id, x: snap(s.x + dx, o.outerW / 2, fullW), y: snap(s.y + dy, o.outerH / 2, h) })
  }
  const up = (t: SeatTable) => {
    const s = start.current
    start.current = null
    if (s && !s.moved) onTable(t)
    else if (drag) onMoved(t, drag.x, drag.y)
    setDrag(null)
  }

  return (
    <div className={`seat-floor ${mode === 'floor' ? 'arranging' : ''}`} ref={box}>
      <div style={{ width: fullW * scale, height: h * scale }}>
        <div className="seat-canvas" style={{ width: fullW, height: h, transform: `scale(${scale})` }}>
          {tables.map((t) => {
            const s = tableShape(t)
            const at = drag?.id === t.id ? drag : t
            const here = people.filter((p) => p.tableId === t.id)
            const leader = here.find((p) => p.leader)
            const label: ReactNode =
              t.shape === 'mark' ? (
                t.name
              ) : (
                <>
                  <strong>{t.name}</strong>
                  <small>
                    {here.length}/{t.seats}
                  </small>
                </>
              )
            return (
              <div key={t.id} className={`seat-table ${t.shape} ${openTable === t.id && mode === 'floor' ? 'open' : ''}`} style={{ left: at.x, top: at.y }}>
                <button
                  className="seat-top"
                  style={{ width: s.w, height: s.h }}
                  aria-label={t.shape === 'mark' ? t.name : `${t.name}，${here.length} 位，共 ${t.seats} 張椅子${leader ? `，桌長 ${leader.name}` : ''}`}
                  onPointerDown={(e) => down(e, t)}
                  onPointerMove={(e) => move(e, t)}
                  onPointerUp={() => mode === 'floor' && up(t)}
                  onPointerCancel={() => {
                    start.current = null
                    setDrag(null)
                  }}
                  // 擺桌子模式的滑鼠點擊由 up 處理；鍵盤操作的 detail 是 0
                  onClick={(e) => (mode === 'seat' || e.detail === 0) && onTable(t)}
                >
                  {label}
                </button>
                {s.seats.map((c, i) => {
                  const who = here.find((p) => p.seat === i + 1)
                  return (
                    <button
                      key={i}
                      className={`seat ${who ? 'taken' : ''} ${who?.leader ? 'leader' : ''} ${who?.unpaid ? 'unpaid' : ''} ${who && who.ref === picked ? 'picked' : ''} ${picked && !who ? 'open' : ''}`}
                      style={{ left: c.x, top: c.y, width: chair.w, height: chair.h }}
                      tabIndex={mode === 'floor' ? -1 : undefined}
                      title={who?.name}
                      aria-label={`${t.name} ${i + 1} 號椅子，${who ? `${who.name}${who.leader ? '（桌長）' : ''}` : '空位'}`}
                      draggable={mode === 'seat' && Boolean(who)}
                      onDragStart={(e) => who && e.dataTransfer.setData('text/plain', who.ref)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault()
                        onDropSeat(e.dataTransfer.getData('text/plain'), t.id, i + 1)
                      }}
                      onClick={() => mode === 'seat' && onSeat(t, i + 1, who)}
                    >
                      {who?.leader && <Crown size={13} className="seat-crown" />}
                      <span>{who?.name ?? i + 1}</span>
                    </button>
                  )
                })}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
