import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CalendarClock, Package, PackageCheck, Plus, Search, Undo2, Wrench } from 'lucide-react'
import {
  supabase,
  type Equipment as Item,
  type EquipmentLoan,
  type EquipmentStatus,
  type LoanStatus,
  type Profile,
  type Project,
} from '../lib/supabase'
import { useMembers } from '../lib/members'
import { useProjects } from '../lib/projects'
import { useRealtime } from '../lib/realtime'
import { PHOTO_BUCKET, useSignedUrls } from '../lib/receipts'
import { addDays, ymd } from '../lib/date'
import { useUI } from '../lib/ui'
import { useAuth } from '../auth/AuthProvider'
import Avatar from '../components/Avatar'
import Drawer from '../components/Drawer'
import CoverPicker from '../components/CoverPicker'
import MentionText from '../components/MentionText'
import MdPreview from '../components/MdPreview'
import { plainText } from '../lib/markdown'

const itemStatuses: Record<EquipmentStatus, string> = { available: '可借用', maintenance: '送修中', retired: '已報廢' }
const loanStatuses: Record<LoanStatus, { label: string; tone: string }> = {
  reserved: { label: '已預約', tone: 'info' },
  out: { label: '借出中', tone: 'warn' },
  returned: { label: '已歸還', tone: 'pos' },
  cancelled: { label: '已取消', tone: 'muted' },
}
const CATEGORIES = ['遊戲機', '影音', '電腦周邊', '桌遊', '露營', '道具', '其他']

const today = () => ymd(new Date())
const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`
const isActive = (l: EquipmentLoan) => l.status === 'reserved' || l.status === 'out'
const overdue = (l: EquipmentLoan) => l.status === 'out' && l.due_on < today()

type Tab = 'items' | 'mine' | 'log'

export default function EquipmentPage() {
  const { profile } = useAuth()
  const { toast } = useUI()
  const members = useMembers()
  const { projects } = useProjects()
  const [items, setItems] = useState<Item[]>([])
  const [loans, setLoans] = useState<EquipmentLoan[]>([])
  const [loaded, setLoaded] = useState(false)
  const [missing, setMissing] = useState(false)
  const [tab, setTab] = useState<Tab>('items')
  const [cat, setCat] = useState('')
  const [query, setQuery] = useState('')
  const [onlyFree, setOnlyFree] = useState(false)
  const [openItem, setOpenItem] = useState<Partial<Item> | null>(null)
  const [params, setParams] = useSearchParams()

  const load = useCallback(async () => {
    const [e, l] = await Promise.all([
      supabase.from('equipment').select('*').order('category').order('name'),
      supabase.from('equipment_loans').select('*').order('starts_on', { ascending: false }).limit(500),
    ])
    if (e.error) {
      setMissing(e.error.code === '42P01' || /equipment/.test(e.error.message))
      setLoaded(true)
      return
    }
    setItems((e.data as Item[]) ?? [])
    setLoans((l.data as EquipmentLoan[]) ?? [])
    setLoaded(true)
  }, [])

  useEffect(() => {
    void load()
  }, [load])
  useRealtime('equipment', load)
  useRealtime('equipment_loans', load)

  // 從通知或搜尋進來：?item=器材ID 或 ?loan=借用ID
  useEffect(() => {
    if (!loaded) return
    const itemId = params.get('item')
    const loanId = params.get('loan')
    if (!itemId && !loanId) return
    const id = itemId ?? loans.find((l) => l.id === loanId)?.equipment_id
    const it = items.find((x) => x.id === id)
    if (it) setOpenItem(it)
    setParams({}, { replace: true })
  }, [loaded, params, items, loans, setParams])

  const activeLoan = useMemo(() => {
    const m = new Map<string, EquipmentLoan>()
    const t = today()
    // 正在借出的優先；其次是今天有效或最近的預約
    for (const l of [...loans].filter(isActive).sort((a, b) => a.starts_on.localeCompare(b.starts_on))) {
      const cur = m.get(l.equipment_id)
      if (l.status === 'out') m.set(l.equipment_id, l)
      else if (!cur && l.due_on >= t) m.set(l.equipment_id, l)
    }
    return m
  }, [loans])

  const categories = useMemo(() => [...new Set(items.map((i) => i.category))], [items])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return items.filter((i) => {
      if (i.status === 'retired' && !q) return false
      if (cat && i.category !== cat) return false
      if (onlyFree) {
        const l = activeLoan.get(i.id)
        if (i.status !== 'available' || (l && (l.status === 'out' || l.starts_on <= today()))) return false
      }
      if (
        q &&
        !`${i.name} ${i.code ?? ''} ${i.category} ${i.location ?? ''} ${i.notes ?? ''}`.toLowerCase().includes(q)
      )
        return false
      return true
    })
  }, [items, cat, query, onlyFree, activeLoan])

  const mine = loans.filter((l) => l.borrower_id === profile?.id && isActive(l))
  const outCount = loans.filter((l) => l.status === 'out').length
  const lateCount = loans.filter(overdue).length

  const setLoanStatus = async (l: EquipmentLoan, status: LoanStatus, note?: string) => {
    const { error } = await supabase
      .from('equipment_loans')
      .update({ status, ...(note !== undefined ? { return_note: note || null } : {}) })
      .eq('id', l.id)
    if (error) return toast(error.message, 'error')
    toast(status === 'out' ? '已借出' : status === 'returned' ? '已歸還，謝謝！' : '已取消預約')
    void load()
  }

  if (missing) {
    return (
      <section className="empty-state">
        <strong>器材借用還沒啟用</strong>
        <p>請管理員先在 Supabase SQL Editor 執行 0020_equipment.sql。</p>
      </section>
    )
  }

  const nameOf = (id: string) => members.find((m) => m.id === id)?.display_name ?? '夥伴'
  const itemOf = (id: string) => items.find((i) => i.id === id)

  return (
    <div className="equipment-page">
      <div className="page-head">
        <div>
          <h1>器材借用</h1>
          <p className="muted">
            共 {items.filter((i) => i.status !== 'retired').length} 件器材・借出中 {outCount} 件
            {lateCount > 0 && <span className="neg">・逾期 {lateCount} 件</span>}
          </p>
        </div>
        <button onClick={() => setOpenItem({ category: '其他', status: 'available' })}>
          <Plus size={16} /> 新增器材
        </button>
      </div>

      <div className="tabs" role="tablist">
        {(
          [
            ['items', '所有器材'],
            ['mine', `我的借用${mine.length ? ` ${mine.length}` : ''}`],
            ['log', '借用紀錄'],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            role="tab"
            aria-selected={tab === k}
            className={tab === k ? 'on' : ''}
            onClick={() => setTab(k)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'items' && (
        <>
          <div className="toolbar">
            <div className="chips">
              <button className={`chip-btn ${cat === '' ? 'on' : ''}`} onClick={() => setCat('')}>
                全部
              </button>
              {categories.map((c) => (
                <button key={c} className={`chip-btn ${cat === c ? 'on' : ''}`} onClick={() => setCat(c)}>
                  {c}
                </button>
              ))}
            </div>
            <span style={{ flex: 1 }} />
            <label className="check small-text">
              <input type="checkbox" checked={onlyFree} onChange={(e) => setOnlyFree(e.target.checked)} />
              只看現在可借
            </label>
            <label className="search">
              <Search size={15} />
              <input placeholder="搜尋名稱、編號…" value={query} onChange={(e) => setQuery(e.target.value)} />
            </label>
          </div>
          {loaded && items.length === 0 && (
            <div className="empty-state">
              <Package size={28} />
              <p>還沒有器材。把夜城的 Switch、投影機、麥克風、桌遊都登記上來，借用就不會亂掉。</p>
            </div>
          )}
          {loaded && items.length > 0 && shown.length === 0 && <div className="empty-state small">沒有符合的器材</div>}
          <div className="equip-grid">
            {shown.map((i) => (
              <ItemCard
                key={i.id}
                item={i}
                loan={activeLoan.get(i.id)}
                borrower={activeLoan.get(i.id) ? nameOf(activeLoan.get(i.id)!.borrower_id) : ''}
                onClick={() => setOpenItem(i)}
              />
            ))}
          </div>
        </>
      )}

      {tab === 'mine' && (
        <div className="panel">
          {mine.length === 0 && <div className="empty-state small">你目前沒有借用或預約的器材</div>}
          <ul className="loan-list">
            {mine.map((l) => (
              <LoanRow
                key={l.id}
                loan={l}
                title={itemOf(l.equipment_id)?.name ?? '器材'}
                who={nameOf(l.borrower_id)}
                project={projects.find((p) => p.id === l.project_id)?.name}
                onOpen={() => setOpenItem(itemOf(l.equipment_id) ?? null)}
                onStatus={setLoanStatus}
              />
            ))}
          </ul>
        </div>
      )}

      {tab === 'log' && (
        <div className="table-panel">
          <table className="rtable">
            <thead>
              <tr>
                <th>器材</th>
                <th>借用人</th>
                <th>期間</th>
                <th>狀態</th>
                <th>用途</th>
              </tr>
            </thead>
            <tbody>
              {loans.length === 0 && (
                <tr>
                  <td colSpan={5}>
                    <div className="empty-state small">還沒有借用紀錄</div>
                  </td>
                </tr>
              )}
              {loans.map((l) => {
                const st = loanStatuses[l.status]
                return (
                  <tr key={l.id} className="clickable" onClick={() => setOpenItem(itemOf(l.equipment_id) ?? null)}>
                    <td>{itemOf(l.equipment_id)?.name ?? '—'}</td>
                    <td>{nameOf(l.borrower_id)}</td>
                    <td>
                      {md(l.starts_on)} – {md(l.due_on)}
                    </td>
                    <td>
                      <span className={`tag ${overdue(l) ? 'neg' : st.tone}`}>{overdue(l) ? '逾期' : st.label}</span>
                    </td>
                    <td className="muted"><MentionText inline text={l.purpose} onTagClick={null} /></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {openItem && (
        <ItemDrawer
          item={openItem}
          loans={loans.filter((l) => l.equipment_id === openItem.id)}
          members={members}
          projects={projects}
          meId={profile?.id ?? ''}
          isAdmin={profile?.role === 'admin'}
          categories={[...new Set([...CATEGORIES, ...categories])]}
          onClose={() => setOpenItem(null)}
          onChanged={(msg, close) => {
            if (msg) toast(msg)
            if (close) setOpenItem(null)
            void load()
          }}
          onLoanStatus={setLoanStatus}
        />
      )}
    </div>
  )
}

function ItemCard({
  item,
  loan,
  borrower,
  onClick,
}: {
  item: Item
  loan?: EquipmentLoan
  borrower: string
  onClick: () => void
}) {
  const urls = useSignedUrls(item.photo ? [item.photo] : [], PHOTO_BUCKET, true)
  let state: { label: string; tone: string }
  if (item.status !== 'available') state = { label: itemStatuses[item.status], tone: 'muted' }
  else if (loan?.status === 'out')
    state = overdue(loan)
      ? { label: `逾期・${borrower}・應 ${md(loan.due_on)} 還`, tone: 'neg' }
      : { label: `借出中・${borrower}・${md(loan.due_on)} 還`, tone: 'warn' }
  else if (loan) state = { label: `${md(loan.starts_on)}–${md(loan.due_on)} ${borrower} 預約`, tone: 'info' }
  else state = { label: '可借用', tone: 'pos' }
  return (
    <button className={`equip-card ${item.status !== 'available' ? 'dim' : ''}`} onClick={onClick}>
      <div className="equip-photo">
        {item.photo && urls[item.photo] ? <img src={urls[item.photo]} alt="" /> : <Package size={28} />}
      </div>
      <div className="equip-text">
        <strong>{item.name}</strong>
        <small className="muted">
          {[item.category, item.code].filter(Boolean).join('・')}
          {item.location && `・${item.location}`}
        </small>
        <span className={`tag ${state.tone}`}>{state.label}</span>
      </div>
    </button>
  )
}

function LoanRow({
  loan,
  title,
  who,
  project,
  onOpen,
  onStatus,
}: {
  loan: EquipmentLoan
  title: string
  who: string
  project?: string
  onOpen?: () => void
  onStatus: (l: EquipmentLoan, s: LoanStatus, note?: string) => void
}) {
  const st = loanStatuses[loan.status]
  const [returning, setReturning] = useState(false)
  const [note, setNote] = useState('')
  return (
    <li className="loan-row">
      <div className="loan-main" onClick={onOpen} role={onOpen ? 'button' : undefined}>
        <strong>{title}</strong>
        <small className="muted">
          {[who, `${md(loan.starts_on)} – ${md(loan.due_on)}`, project, plainText(loan.purpose)].filter(Boolean).join('・')}
        </small>
        {loan.return_note && <small className="muted">歸還備註：<MentionText inline text={loan.return_note} onTagClick={null} /></small>}
      </div>
      <span className={`tag ${overdue(loan) ? 'neg' : st.tone}`}>{overdue(loan) ? '逾期' : st.label}</span>
      <div className="row-left">
        {loan.status === 'reserved' && (
          <>
            <button className="small" onClick={() => onStatus(loan, 'out')}>
              <PackageCheck size={14} /> 借出
            </button>
            <button className="ghost small" onClick={() => onStatus(loan, 'cancelled')}>
              取消
            </button>
          </>
        )}
        {loan.status === 'out' && !returning && (
          <button className="small" onClick={() => setReturning(true)}>
            <Undo2 size={14} /> 歸還
          </button>
        )}
      </div>
      {returning && (
        <div className="loan-return">
          <input
            autoFocus
            placeholder="歸還狀況（選填），例：手把有點飄"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && onStatus(loan, 'returned', note)}
          />
          <button className="small" onClick={() => onStatus(loan, 'returned', note)}>
            確認歸還
          </button>
          <button className="ghost small" onClick={() => setReturning(false)}>
            取消
          </button>
        </div>
      )}
    </li>
  )
}

function ItemDrawer({
  item,
  loans,
  members,
  projects,
  meId,
  isAdmin,
  categories,
  onClose,
  onChanged,
  onLoanStatus,
}: {
  item: Partial<Item>
  loans: EquipmentLoan[]
  members: Profile[]
  projects: Project[]
  meId: string
  isAdmin: boolean
  categories: string[]
  onClose: () => void
  onChanged: (msg: string, close?: boolean) => void
  onLoanStatus: (l: EquipmentLoan, s: LoanStatus, note?: string) => void
}) {
  const { confirm } = useUI()
  const [id] = useState(() => item.id ?? crypto.randomUUID())
  const [editing, setEditing] = useState(!item.id)
  const [name, setName] = useState(item.name ?? '')
  const [category, setCategory] = useState(item.category ?? '其他')
  const [code, setCode] = useState(item.code ?? '')
  const [location, setLocation] = useState(item.location ?? '')
  const [keeper, setKeeper] = useState(item.keeper_id ?? '')
  const [notes, setNotes] = useState(item.notes ?? '')
  const [photo, setPhoto] = useState<string | null>(item.photo ?? null)
  const [status, setStatus] = useState<EquipmentStatus>(item.status ?? 'available')
  const [error, setError] = useState<string | null>(null)

  // 借用表單
  const [borrower, setBorrower] = useState(meId)
  const [from, setFrom] = useState(today())
  const [to, setTo] = useState(ymd(addDays(new Date(), 3)))
  const [projectId, setProjectId] = useState('')
  const [purpose, setPurpose] = useState('')
  const [now, setNow] = useState(true)
  const [loanError, setLoanError] = useState<string | null>(null)

  const save = async () => {
    if (!name.trim()) return setError('請輸入器材名稱')
    const row = {
      name: name.trim(),
      category: category.trim() || '其他',
      code: code.trim() || null,
      location: location.trim() || null,
      keeper_id: keeper || null,
      notes: notes.trim() || null,
      photo,
      status,
    }
    const { error } = item.id
      ? await supabase.from('equipment').update(row).eq('id', item.id)
      : await supabase.from('equipment').insert({ ...row, id })
    if (error) return setError(error.code === '23505' ? '這個編號已經被其他器材使用' : error.message)
    setEditing(false)
    onChanged(item.id ? '已更新器材' : '已新增器材', !item.id)
  }

  const remove = async () => {
    const ok = await confirm({
      title: `刪除「${item.name}」？`,
      body: '借用紀錄也會一起刪除，無法復原。',
      danger: true,
      okLabel: '刪除',
    })
    if (!ok || !item.id) return
    const { error } = await supabase.from('equipment').delete().eq('id', item.id)
    if (error) return setError(error.message)
    onChanged('已刪除器材', true)
  }

  const borrow = async () => {
    setLoanError(null)
    if (!item.id) return
    if (to < from) return setLoanError('歸還日不能早於借用日')
    const { error } = await supabase.from('equipment_loans').insert({
      equipment_id: item.id,
      borrower_id: borrower || meId,
      starts_on: from,
      due_on: to,
      project_id: projectId || null,
      purpose: purpose.trim() || null,
      status: now && from <= today() ? 'out' : 'reserved',
    })
    if (error) return setLoanError(error.message)
    setPurpose('')
    onChanged(now && from <= today() ? '已登記借出' : '已預約')
  }

  const nameOf = (uid: string) => members.find((m) => m.id === uid)?.display_name ?? '夥伴'
  const active = loans.filter(isActive).sort((a, b) => a.starts_on.localeCompare(b.starts_on))
  const history = loans.filter((l) => !isActive(l))
  const keeperP = members.find((m) => m.id === item.keeper_id)

  return (
    <Drawer
      title={item.id ? (editing ? '編輯器材' : '器材') : '新增器材'}
      onClose={onClose}
      footer={
        editing ? (
          <>
            {item.id && isAdmin && (
              <button className="ghost danger" onClick={remove}>
                刪除
              </button>
            )}
            <span style={{ flex: 1 }} />
            <button className="ghost" onClick={() => (item.id ? setEditing(false) : onClose())}>
              取消
            </button>
            <button onClick={save}>儲存</button>
          </>
        ) : undefined
      }
    >
      {editing ? (
        <>
          <CoverPicker value={photo} folder={`equipment/${id}`} onChange={setPhoto} label="上傳照片" aspect="4 / 3" />
          <div className="props">
            <span className="prop-label">名稱</span>
            <input
              autoFocus
              placeholder="例：Nintendo Switch 主機 A"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <span className="prop-label">分類</span>
            <input list="equip-cats" value={category} onChange={(e) => setCategory(e.target.value)} />
            <datalist id="equip-cats">
              {categories.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
            <span className="prop-label">編號</span>
            <input placeholder="例：NC-001（選填）" value={code} onChange={(e) => setCode(e.target.value)} />
            <span className="prop-label">存放位置</span>
            <input placeholder="例：KID 家、倉庫 B 櫃" value={location} onChange={(e) => setLocation(e.target.value)} />
            <span className="prop-label">保管人</span>
            <select value={keeper} onChange={(e) => setKeeper(e.target.value)}>
              <option value="">未指定</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.display_name}
                </option>
              ))}
            </select>
            <span className="prop-label">狀態</span>
            <div className="seg">
              {(Object.keys(itemStatuses) as EquipmentStatus[]).map((s) => (
                <button type="button" key={s} className={status === s ? 'on' : ''} onClick={() => setStatus(s)}>
                  {s === 'maintenance' && <Wrench size={12} />} {itemStatuses[s]}
                </button>
              ))}
            </div>
          </div>
          <span className="prop-label">備註</span>
          <textarea
            rows={3}
            placeholder="配件清單、注意事項…"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
          <MdPreview text={notes} />
          {error && <p className="error">{error}</p>}
        </>
      ) : (
        <>
          <ItemHeader item={item as Item} keeper={keeperP} onEdit={() => setEditing(true)} />

          {item.status === 'available' && (
            <div className="panel borrow-box">
              <h3>
                <CalendarClock size={16} /> 借用登記
              </h3>
              <div className="props">
                <span className="prop-label">借用人</span>
                <select value={borrower} onChange={(e) => setBorrower(e.target.value)}>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.display_name}
                      {m.id === meId ? '（我）' : ''}
                    </option>
                  ))}
                </select>
                <span className="prop-label">期間</span>
                <div className="row-left wrap">
                  <input
                    type="date"
                    value={from}
                    onChange={(e) => {
                      setFrom(e.target.value)
                      if (to < e.target.value) setTo(e.target.value)
                    }}
                  />
                  <span className="muted">至</span>
                  <input type="date" min={from} value={to} onChange={(e) => setTo(e.target.value)} />
                </div>
                <span className="prop-label">活動</span>
                <select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                  <option value="">不屬於活動</option>
                  {projects
                    .filter((p) => p.status !== 'archived')
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                </select>
                <span className="prop-label">用途</span>
                <input placeholder="例：寒假聚會比賽用" value={purpose} onChange={(e) => setPurpose(e.target.value)} />
              </div>
              {from <= today() && (
                <label className="check small-text">
                  <input type="checkbox" checked={now} onChange={(e) => setNow(e.target.checked)} />
                  現在就拿走（直接登記借出）
                </label>
              )}
              {loanError && <p className="error">{loanError}</p>}
              <button onClick={borrow}>{now && from <= today() ? '登記借出' : '預約'}</button>
            </div>
          )}

          {active.length > 0 && (
            <>
              <h3 className="drawer-sub">目前的借用與預約</h3>
              <ul className="loan-list">
                {active.map((l) => (
                  <LoanRow
                    key={l.id}
                    loan={l}
                    title={nameOf(l.borrower_id)}
                    who=""
                    project={projects.find((p) => p.id === l.project_id)?.name}
                    onStatus={onLoanStatus}
                  />
                ))}
              </ul>
            </>
          )}

          <h3 className="drawer-sub">借用紀錄</h3>
          {history.length === 0 && <p className="muted small-text">還沒有紀錄</p>}
          <ul className="loan-history">
            {history.slice(0, 30).map((l) => (
              <li key={l.id}>
                <Avatar profile={members.find((m) => m.id === l.borrower_id) ?? null} size={20} />
                <span>{nameOf(l.borrower_id)}</span>
                <span className="muted">
                  {md(l.starts_on)} – {md(l.due_on)}
                </span>
                <span className={`tag ${loanStatuses[l.status].tone}`}>{loanStatuses[l.status].label}</span>
                {l.return_note && <MentionText inline className="muted small-text" text={l.return_note} onTagClick={null} />}
              </li>
            ))}
          </ul>
        </>
      )}
    </Drawer>
  )
}

function ItemHeader({ item, keeper, onEdit }: { item: Item; keeper?: Profile; onEdit: () => void }) {
  const urls = useSignedUrls(item.photo ? [item.photo] : [], PHOTO_BUCKET)
  return (
    <div className="item-head">
      {item.photo && urls[item.photo] && <img className="item-photo" src={urls[item.photo]} alt="" />}
      <div className="row-between">
        <div>
          <h2>{item.name}</h2>
          <small className="muted">
            {[
              item.category,
              item.code,
              item.location && `放在 ${item.location}`,
              keeper && `${keeper.display_name} 保管`,
            ]
              .filter(Boolean)
              .join('・')}
          </small>
        </div>
        <button className="ghost small" onClick={onEdit}>
          編輯
        </button>
      </div>
      {item.status !== 'available' && <span className="tag">{itemStatuses[item.status]}</span>}
      {item.notes && <MentionText className="small-text" text={item.notes} />}
    </div>
  )
}
