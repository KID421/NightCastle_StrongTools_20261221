import { useCallback, useEffect, useMemo, useState } from 'react'
import { Copy, Download, ExternalLink, Pencil, Plus, ScanLine, Search, Ticket, UserCheck } from 'lucide-react'
import {
  supabase,
  type Account,
  type Project,
  type Registration,
  type RegStatus,
  type TicketType,
} from '../../lib/supabase'
import { eventUrl, isExpired, regStatuses, ticketUrl } from '../../lib/registration'
import { useRealtime } from '../../lib/realtime'
import { twd } from '../../lib/date'
import { useUI } from '../../lib/ui'
import Drawer from '../../components/Drawer'
import CheckInScanner from '../../components/CheckInScanner'

type Filter = 'valid' | 'pending' | 'checked' | 'all'

const toLocalInput = (iso: string | null) => {
  if (!iso) return ''
  const d = new Date(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

export default function RegistrationTab({
  project,
  accounts,
  isAdmin,
  onProjectSaved,
}: {
  project: Project
  accounts: Account[]
  isAdmin: boolean
  onProjectSaved: () => void
}) {
  const { toast, confirm } = useUI()
  const [tickets, setTickets] = useState<TicketType[]>([])
  const [regs, setRegs] = useState<Registration[]>([])
  const [loaded, setLoaded] = useState(false)
  const [editingTicket, setEditingTicket] = useState<Partial<TicketType> | null>(null)
  const [openReg, setOpenReg] = useState<Registration | null>(null)
  const [scanning, setScanning] = useState(false)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('valid')

  // 報名設定表單
  const [enabled, setEnabled] = useState(project.reg_enabled)
  const [slug, setSlug] = useState(project.reg_slug ?? '')
  const [deadline, setDeadline] = useState(toLocalInput(project.reg_deadline))
  const [intro, setIntro] = useState(project.reg_intro ?? '')
  const [accountId, setAccountId] = useState(project.reg_account_id ?? '')
  const dirty =
    enabled !== project.reg_enabled ||
    slug !== (project.reg_slug ?? '') ||
    deadline !== toLocalInput(project.reg_deadline) ||
    intro !== (project.reg_intro ?? '') ||
    accountId !== (project.reg_account_id ?? '')

  const load = useCallback(async () => {
    const [t, r] = await Promise.all([
      supabase.from('ticket_types').select('*').eq('project_id', project.id).order('sort').order('price'),
      supabase.from('registrations').select('*').eq('project_id', project.id).order('created_at', { ascending: false }),
    ])
    if (t.error) toast(t.error.message, 'error')
    setTickets((t.data as TicketType[]) ?? [])
    setRegs((r.data as Registration[]) ?? [])
    setLoaded(true)
  }, [project.id, toast])

  useEffect(() => {
    void load()
  }, [load])
  useRealtime('registrations', load)
  useRealtime('ticket_types', load)

  const valid = regs.filter((r) => r.status === 'paid' || r.status === 'free')
  const revenue = regs.filter((r) => r.status === 'paid').reduce((s, r) => s + r.amount, 0)
  const checked = valid.filter((r) => r.checked_in_at).length
  const pendingCount = regs.filter((r) => r.status === 'pending' && !isExpired(r)).length
  const soldBy = (id: string) => valid.filter((r) => r.ticket_type_id === id).length

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return regs.filter((r) => {
      if (filter === 'valid' && !(r.status === 'paid' || r.status === 'free')) return false
      if (filter === 'pending' && !(r.status === 'pending' && !isExpired(r))) return false
      if (filter === 'checked' && !r.checked_in_at) return false
      if (q && !`${r.name} ${r.email} ${r.phone ?? ''} ${r.discord ?? ''}`.toLowerCase().includes(q)) return false
      return true
    })
  }, [regs, query, filter])

  const saveSettings = async () => {
    const s = slug.trim().toLowerCase()
    if (enabled && !s) return toast('開放報名前請先設定網址代稱', 'error')
    if (s && !/^[a-z0-9][a-z0-9-]{1,48}$/.test(s))
      return toast('網址代稱只能用小寫英文、數字和 -，至少 2 個字', 'error')
    if (enabled && !tickets.some((t) => t.active)) return toast('請先新增至少一種票種', 'error')
    const { error } = await supabase
      .from('projects')
      .update({
        reg_enabled: enabled,
        reg_slug: s || null,
        reg_deadline: deadline ? new Date(deadline).toISOString() : null,
        reg_intro: intro.trim() || null,
        reg_account_id: accountId || null,
      })
      .eq('id', project.id)
    if (error) return toast(error.code === '23505' ? '這個網址代稱已經被其他活動使用' : error.message, 'error')
    toast('已儲存報名設定')
    onProjectSaved()
  }

  const copy = async (text: string) => {
    await navigator.clipboard.writeText(text)
    toast('已複製連結')
  }

  const checkIn = async (r: Registration, undo = false) => {
    const { error } = await supabase.rpc('check_in', { p_token: r.ticket_token, p_undo: undo })
    if (error) return toast(error.message, 'error')
    toast(undo ? `已取消 ${r.name} 的報到` : `${r.name} 報到完成`)
    void load()
  }

  const setStatus = async (r: Registration, status: RegStatus, label: string) => {
    const ok = await confirm({
      title: `將 ${r.name} 的報名${label}？`,
      body:
        status === 'refunded'
          ? '這只會更新名單狀態，實際退款請到綠界廠商後台操作，並在記帳補一筆支出。'
          : '名額會釋出給其他人。',
      danger: true,
      okLabel: label,
    })
    if (!ok) return
    const { error } = await supabase.from('registrations').update({ status }).eq('id', r.id)
    if (error) return toast(error.message, 'error')
    setOpenReg(null)
    toast(`已${label}`)
    void load()
  }

  const exportCsv = () => {
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`
    const lines = [
      [
        '報名時間',
        '姓名',
        'Email',
        '手機',
        'Discord',
        '票種',
        '金額',
        '狀態',
        '付款時間',
        '報到時間',
        '備註',
        '綠界交易編號',
      ].join(','),
      ...shown.map((r) =>
        [
          new Date(r.created_at).toLocaleString('zh-TW', { hour12: false }),
          r.name,
          r.email,
          r.phone ?? '',
          r.discord ?? '',
          r.ticket_name,
          String(r.amount),
          regStatuses[isExpired(r) ? 'expired' : r.status].label,
          r.paid_at ? new Date(r.paid_at).toLocaleString('zh-TW', { hour12: false }) : '',
          r.checked_in_at ? new Date(r.checked_in_at).toLocaleString('zh-TW', { hour12: false }) : '',
          r.note ?? '',
          r.payment?.TradeNo ?? '',
        ]
          .map(esc)
          .join(','),
      ),
    ]
    const blob = new Blob(['\ufeff' + lines.join('\n')], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${project.name}_報名名單.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const publicUrl = project.reg_slug ? eventUrl(project.reg_slug) : null

  return (
    <div className="reg-tab">
      <div className="stats">
        <div className="stat">
          <small>報名人數</small>
          <strong>{valid.length}</strong>
          <span className="muted">{pendingCount ? `另有 ${pendingCount} 筆付款中` : '已付款與免費報名'}</span>
        </div>
        <div className="stat">
          <small>報名收入</small>
          <strong className="pos">{twd(revenue)}</strong>
          <span className="muted">已自動記入收支</span>
        </div>
        <div className="stat">
          <small>已報到</small>
          <strong>
            {checked}/{valid.length}
          </strong>
          <div className="meter-track">
            <div
              className="meter-fill done"
              style={{ width: `${valid.length ? (checked / valid.length) * 100 : 0}%` }}
            />
          </div>
        </div>
      </div>

      <div className="project-cols">
        <div className="panel settings-block">
          <div className="settings-row">
            <div className="settings-text">
              <strong>開放報名</strong>
              <small className="muted">
                {project.reg_enabled ? '報名頁公開中，任何人都能報名' : '關閉時報名頁不會公開'}
              </small>
            </div>
            <label className="switch">
              <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
              <span />
            </label>
          </div>
          <div className="props">
            <span className="prop-label">網址代稱</span>
            <input
              placeholder="例：gamejam-2027"
              value={slug}
              onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
            />
            <span className="prop-label">報名截止</span>
            <input type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
            <span className="prop-label">收入存入</span>
            <select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
              <option value="">預設（第一個帳戶）</option>
              {accounts
                .filter((a) => !a.archived)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
            </select>
          </div>
          <span className="prop-label">活動介紹（顯示在報名頁）</span>
          <textarea
            rows={5}
            placeholder="活動內容、流程、費用包含哪些、注意事項…"
            value={intro}
            onChange={(e) => setIntro(e.target.value)}
          />
          <div className="row-left wrap">
            <button onClick={saveSettings} disabled={!dirty}>
              儲存報名設定
            </button>
            {publicUrl && project.reg_enabled && (
              <>
                <button className="ghost" onClick={() => copy(publicUrl)}>
                  <Copy size={14} /> 複製報名連結
                </button>
                <a className="ghost button-like" href={publicUrl} target="_blank" rel="noreferrer">
                  <ExternalLink size={14} /> 開啟報名頁
                </a>
              </>
            )}
          </div>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h3>票種</h3>
            <button
              className="ghost small"
              onClick={() => setEditingTicket({ price: 0, active: true, sort: tickets.length })}
            >
              <Plus size={14} /> 新增票種
            </button>
          </div>
          {loaded && tickets.length === 0 && (
            <div className="empty-state small">還沒有票種，例如「早鳥票 NT$ 1,800，限 20 位」</div>
          )}
          <ul className="ticket-list">
            {tickets.map((t) => (
              <li key={t.id} className={t.active ? '' : 'inactive'} onClick={() => setEditingTicket(t)}>
                <Ticket size={16} className="muted" />
                <div className="ticket-list-text">
                  <strong>
                    {t.name} {!t.active && <span className="tag">停售</span>}
                  </strong>
                  <small className="muted">
                    已報名 {soldBy(t.id)}
                    {t.capacity ? ` / ${t.capacity}` : ''} 位
                  </small>
                </div>
                <strong>{t.price ? twd(t.price) : '免費'}</strong>
                <Pencil size={14} className="muted" />
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="section-head">
        <h3>報名名單</h3>
        <div className="row-left">
          <button className="ghost small" onClick={exportCsv} disabled={!shown.length}>
            <Download size={14} /> 匯出 CSV
          </button>
          <button className="small" onClick={() => setScanning(true)}>
            <ScanLine size={14} /> 掃碼報到
          </button>
        </div>
      </div>
      <div className="toolbar">
        <div className="seg">
          {(
            [
              ['valid', `已報名 ${valid.length}`],
              ['pending', `付款中 ${pendingCount}`],
              ['checked', `已報到 ${checked}`],
              ['all', '全部'],
            ] as const
          ).map(([k, label]) => (
            <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>
              {label}
            </button>
          ))}
        </div>
        <label className="search">
          <Search size={15} />
          <input placeholder="搜尋姓名、Email、手機…" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
      </div>

      <div className="table-panel">
        <table className="regs rtable">
          <thead>
            <tr>
              <th>報名者</th>
              <th>票種</th>
              <th>狀態</th>
              <th className="num">金額</th>
              <th style={{ width: 150 }}>報到</th>
            </tr>
          </thead>
          <tbody>
            {loaded && shown.length === 0 && (
              <tr>
                <td colSpan={5}>
                  <div className="empty-state small">
                    {regs.length
                      ? '沒有符合的報名'
                      : project.reg_enabled
                        ? '還沒有人報名'
                        : '開放報名後，名單會出現在這裡'}
                  </div>
                </td>
              </tr>
            )}
            {shown.map((r) => {
              const st = regStatuses[isExpired(r) ? 'expired' : r.status]
              const ok = r.status === 'paid' || r.status === 'free'
              return (
                <tr key={r.id} className="clickable" onClick={() => setOpenReg(r)}>
                  <td>
                    <div className="reg-who">
                      <strong>{r.name}</strong>
                      <small className="muted">{r.email}</small>
                    </div>
                  </td>
                  <td>{r.ticket_name}</td>
                  <td>
                    <span className={`tag ${st.tone}`}>{st.label}</span>
                  </td>
                  <td className="num">{r.amount ? r.amount.toLocaleString('zh-TW') : '免費'}</td>
                  <td onClick={(e) => e.stopPropagation()}>
                    {ok &&
                      (r.checked_in_at ? (
                        <span className="pos small-text checked-at">
                          <UserCheck size={14} />{' '}
                          {new Date(r.checked_in_at).toLocaleTimeString('zh-TW', {
                            hour12: false,
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      ) : (
                        <button className="ghost small" onClick={() => checkIn(r)}>
                          報到
                        </button>
                      ))}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {editingTicket && (
        <TicketDrawer
          ticket={editingTicket}
          projectId={project.id}
          sold={editingTicket.id ? soldBy(editingTicket.id) : 0}
          hasRegs={Boolean(editingTicket.id && regs.some((r) => r.ticket_type_id === editingTicket.id))}
          onClose={() => setEditingTicket(null)}
          onSaved={(msg) => {
            setEditingTicket(null)
            toast(msg)
            void load()
          }}
        />
      )}

      {openReg && (
        <Drawer title="報名資料" onClose={() => setOpenReg(null)}>
          <div className="reg-detail">
            <h2>{openReg.name}</h2>
            <span className={`tag ${regStatuses[isExpired(openReg) ? 'expired' : openReg.status].tone}`}>
              {regStatuses[isExpired(openReg) ? 'expired' : openReg.status].label}
            </span>
            <dl className="kv">
              <dt>票種</dt>
              <dd>
                {openReg.ticket_name}（{openReg.amount ? twd(openReg.amount) : '免費'}）
              </dd>
              <dt>Email</dt>
              <dd>
                <a href={`mailto:${openReg.email}`}>{openReg.email}</a>
              </dd>
              <dt>手機</dt>
              <dd>{openReg.phone ? <a href={`tel:${openReg.phone}`}>{openReg.phone}</a> : '—'}</dd>
              <dt>Discord</dt>
              <dd>{openReg.discord ?? '—'}</dd>
              <dt>備註</dt>
              <dd className="pre">{openReg.note ?? '—'}</dd>
              <dt>報名時間</dt>
              <dd>{new Date(openReg.created_at).toLocaleString('zh-TW', { hour12: false })}</dd>
              {openReg.paid_at && (
                <>
                  <dt>付款時間</dt>
                  <dd>{new Date(openReg.paid_at).toLocaleString('zh-TW', { hour12: false })}</dd>
                  <dt>綠界交易</dt>
                  <dd>
                    {openReg.payment?.TradeNo ?? '—'} · {openReg.payment?.PaymentType ?? ''}
                  </dd>
                </>
              )}
              <dt>報到</dt>
              <dd>
                {openReg.checked_in_at
                  ? new Date(openReg.checked_in_at).toLocaleString('zh-TW', { hour12: false })
                  : '尚未報到'}
              </dd>
            </dl>
            <div className="row-left wrap">
              <button className="ghost small" onClick={() => copy(ticketUrl(openReg.ticket_token))}>
                <Copy size={14} /> 複製票券連結
              </button>
              {openReg.checked_in_at && (
                <button className="ghost small" onClick={() => checkIn(openReg, true).then(() => setOpenReg(null))}>
                  取消報到
                </button>
              )}
              {['paid', 'free', 'pending'].includes(openReg.status) && (
                <button className="ghost small danger" onClick={() => setStatus(openReg, 'cancelled', '取消')}>
                  取消報名
                </button>
              )}
              {isAdmin && openReg.status === 'paid' && (
                <button className="ghost small danger" onClick={() => setStatus(openReg, 'refunded', '標記為已退款')}>
                  標記已退款
                </button>
              )}
            </div>
          </div>
        </Drawer>
      )}

      {scanning && <CheckInScanner projectId={project.id} onClose={() => setScanning(false)} onDone={load} />}
    </div>
  )
}

function TicketDrawer({
  ticket,
  projectId,
  sold,
  hasRegs,
  onClose,
  onSaved,
}: {
  ticket: Partial<TicketType>
  projectId: string
  sold: number
  hasRegs: boolean
  onClose: () => void
  onSaved: (msg: string) => void
}) {
  const { confirm } = useUI()
  const [name, setName] = useState(ticket.name ?? '')
  const [price, setPrice] = useState(ticket.price ? String(ticket.price) : '')
  const [capacity, setCapacity] = useState(ticket.capacity ? String(ticket.capacity) : '')
  const [desc, setDesc] = useState(ticket.description ?? '')
  const [active, setActive] = useState(ticket.active ?? true)
  const [error, setError] = useState<string | null>(null)

  const save = async () => {
    if (!name.trim()) return setError('請輸入票種名稱')
    const cap = capacity ? Number(capacity) : null
    if (cap != null && cap < sold) return setError(`名額不能少於已報名的 ${sold} 位`)
    const row = {
      project_id: projectId,
      name: name.trim(),
      price: Number(price) || 0,
      capacity: cap,
      description: desc.trim() || null,
      active,
      sort: ticket.sort ?? 0,
    }
    const { error } = ticket.id
      ? await supabase.from('ticket_types').update(row).eq('id', ticket.id)
      : await supabase.from('ticket_types').insert(row)
    if (error) return setError(error.message)
    onSaved(ticket.id ? '已更新票種' : '已新增票種')
  }

  const remove = async () => {
    const ok = await confirm({ title: `刪除「${name}」？`, body: '刪除後無法復原。', danger: true, okLabel: '刪除' })
    if (!ok || !ticket.id) return
    const { error } = await supabase.from('ticket_types').delete().eq('id', ticket.id)
    if (error) return setError(error.message)
    onSaved('已刪除票種')
  }

  return (
    <Drawer
      title={ticket.id ? '編輯票種' : '新增票種'}
      onClose={onClose}
      footer={
        <>
          {ticket.id && !hasRegs && (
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
        <span className="prop-label">名稱</span>
        <input autoFocus placeholder="例：早鳥票" value={name} onChange={(e) => setName(e.target.value)} />
        <span className="prop-label">價格</span>
        <input
          inputMode="numeric"
          placeholder="0 代表免費"
          value={price}
          disabled={hasRegs}
          onChange={(e) => setPrice(e.target.value.replace(/[^\d]/g, ''))}
        />
        <span className="prop-label">名額</span>
        <input
          inputMode="numeric"
          placeholder="留空代表不限"
          value={capacity}
          onChange={(e) => setCapacity(e.target.value.replace(/[^\d]/g, ''))}
        />
        <span className="prop-label">販售中</span>
        <label className="switch">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
          <span />
        </label>
      </div>
      {hasRegs && <p className="muted small-text">已經有人報名，價格不能再修改；可以停售後新增另一種票。</p>}
      <span className="prop-label">說明</span>
      <textarea
        rows={3}
        placeholder="例：12/31 前報名、含兩晚住宿與早餐"
        value={desc}
        onChange={(e) => setDesc(e.target.value)}
      />
      {error && <p className="error">{error}</p>}
    </Drawer>
  )
}
