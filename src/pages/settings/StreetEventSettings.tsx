import { useCallback, useEffect, useState } from 'react'
import { PartyPopper, Pencil, Plus } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useUI } from '../../lib/ui'
import { formatDateTime, toLocalInput } from '../../lib/date'
import { costumes, type Costume } from '../../lib/streetEvent'
import Drawer from '../../components/Drawer'

interface StreetEvent {
  id: string
  name: string
  costume: Costume
  goal: number
  starts_at: string
  ends_at: string
}
interface Count {
  event_id: string
  people: number
  turns: number
}

const DAY = 86400_000

/** 夜城街道的限時活動：新增、修改、刪除、看參加人數 */
export default function StreetEventSettings() {
  const [list, setList] = useState<StreetEvent[] | null>(null)
  const [counts, setCounts] = useState<Record<string, Count>>({})
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState<StreetEvent | 'new' | null>(null)
  const [now, setNow] = useState(0)

  const load = useCallback(async () => {
    const [e, c] = await Promise.all([
      supabase.from('street_events').select('id,name,costume,goal,starts_at,ends_at').order('starts_at', { ascending: false }).limit(20),
      supabase.rpc('street_event_counts'),
    ])
    setNow(Date.now())
    setError(e.error?.message ?? null)
    setList((e.data as StreetEvent[] | null) ?? [])
    setCounts(Object.fromEntries(((c.data as Count[] | null) ?? []).map((x) => [x.event_id, x])))
  }, [])
  useEffect(() => {
    const t = setTimeout(() => void load())
    return () => clearTimeout(t)
  }, [load])

  return (
    <div className="panel settings-block">
      <div className="settings-row">
        <span className="settings-icon">
          <PartyPopper size={18} />
        </span>
        <div className="settings-text">
          <strong>夜城街道限時活動</strong>
          <small className="muted">時間一到自動開始和結束。可以全街變裝，也可以讓大家合力烤一根巨大香腸。排定後會顯示在首頁與公開官網。</small>
        </div>
        <button className="small" disabled={!list || !!error} onClick={() => setOpen('new')}>
          <Plus size={14} /> 新增活動
        </button>
      </div>
      {error && <p className="error small-text">讀取活動失敗：{error}（請先執行 0040 的 SQL）</p>}
      {!error && list?.length === 0 && <div className="empty-state small">還沒有活動，按「新增活動」安排第一場</div>}
      <div className="sound-list">
        {list?.map((e) => {
          const c = counts[e.id]
          const state = now >= Date.parse(e.ends_at) ? '已結束' : now >= Date.parse(e.starts_at) ? '進行中' : '未開始'
          return (
            <div key={e.id} className="sound-row street-event-row">
              <div>
                <strong>{e.name}</strong> <span className={`chip ${state === '進行中' ? 'on' : ''}`}>{state}</span>
                <small className="muted">
                  {formatDateTime(e.starts_at)} – {formatDateTime(e.ends_at)}・{costumes[e.costume]}
                  {e.goal > 0 && `・巨大香腸 ${Math.min(c?.turns ?? 0, e.goal).toLocaleString('zh-TW')} / ${e.goal.toLocaleString('zh-TW')} 下`}
                  {c && `・${c.people} 人參加`}
                </small>
              </div>
              <button className="icon-btn" aria-label={`編輯 ${e.name}`} title="編輯" onClick={() => setOpen(e)}>
                <Pencil size={15} />
              </button>
            </div>
          )
        })}
      </div>
      {open && (
        <EventForm
          event={open === 'new' ? null : open}
          onClose={() => setOpen(null)}
          onSaved={() => {
            setOpen(null)
            void load()
          }}
        />
      )}
    </div>
  )
}

function EventForm({ event, onClose, onSaved }: { event: StreetEvent | null; onClose: () => void; onSaved: () => void }) {
  const { toast, confirm } = useUI()
  const [name, setName] = useState(event?.name ?? '')
  const [costume, setCostume] = useState<Costume>(event?.costume ?? 'party')
  const [giant, setGiant] = useState(event ? event.goal > 0 : true)
  const [goal, setGoal] = useState(String(event?.goal || 1000))
  const [start, setStart] = useState(toLocalInput(event?.starts_at ?? null))
  const [end, setEnd] = useState(toLocalInput(event?.ends_at ?? null))
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const turns = Math.floor(Number(goal))

  const save = async () => {
    const from = Date.parse(start)
    const to = Date.parse(end)
    if (!name.trim()) return setError('請填活動名稱')
    if (!from || !to) return setError('請選開始與結束時間')
    if (to <= from) return setError('結束時間要晚於開始時間')
    if (to - from > 7 * DAY) return setError('一場活動最長 7 天')
    if (giant && !(turns >= 1 && turns <= 100000)) return setError('翻面次數請填 1 到 100,000')
    const row = {
      name: name.trim(),
      costume,
      goal: giant ? turns : 0,
      starts_at: new Date(from).toISOString(),
      ends_at: new Date(to).toISOString(),
    }
    setBusy(true)
    const { error } = event
      ? await supabase.from('street_events').update(row).eq('id', event.id)
      : await supabase.from('street_events').insert(row)
    setBusy(false)
    if (error) return setError(error.message)
    toast(event ? '已更新活動' : '已新增活動')
    onSaved()
  }

  const remove = async () => {
    if (!event) return
    const ok = await confirm({
      title: `刪除「${event.name}」？`,
      body: '參加紀錄會一起刪除，無法復原。已經拿到的徽章不受影響。',
      danger: true,
      okLabel: '刪除',
    })
    if (!ok) return
    const { error } = await supabase.from('street_events').delete().eq('id', event.id)
    if (error) return setError(error.message)
    toast('已刪除活動')
    onSaved()
  }

  return (
    <Drawer
      title={event ? '編輯街道活動' : '新增街道活動'}
      onClose={onClose}
      footer={
        <>
          {event && (
            <button className="ghost danger" onClick={() => void remove()}>
              刪除
            </button>
          )}
          <span style={{ flex: 1 }} />
          <button className="ghost" onClick={onClose}>
            取消
          </button>
          <button disabled={busy} onClick={() => void save()}>
            儲存
          </button>
        </>
      }
    >
      <div className="props">
        <label className="prop-label" htmlFor="se-name">名稱</label>
        <input id="se-name" maxLength={20} placeholder="例如：尾牙之夜" value={name} onChange={(e) => setName(e.target.value)} />
        <label className="prop-label" htmlFor="se-start">開始</label>
        <input id="se-start" type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />
        <label className="prop-label" htmlFor="se-end">結束</label>
        <input id="se-end" type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} />
        <label className="prop-label" htmlFor="se-costume">全街變裝</label>
        <select id="se-costume" value={costume} onChange={(e) => setCostume(e.target.value as Costume)}>
          {Object.entries(costumes).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <label className="check">
        <input type="checkbox" checked={giant} onChange={(e) => setGiant(e.target.checked)} />
        合力烤巨大香腸
      </label>
      {giant && (
        <>
          <div className="props">
            <label className="prop-label" htmlFor="se-goal">要翻幾下才烤好</label>
            <input id="se-goal" type="number" min={1} max={100000} value={goal} onChange={(e) => setGoal(e.target.value)} />
          </div>
          <p className="muted small-text">
            每人每秒最多翻 2 下
            {turns > 0 && `，10 個人一起翻最快約 ${Math.max(1, Math.ceil(turns / 20 / 60))} 分鐘烤好`}
            。烤好時全街會一起變成香腸人 30 秒。
          </p>
        </>
      )}
      <p className="muted small-text">同一時間只會進行一場；時間重疊時，以比較晚開始的那場為準。</p>
      {error && <p className="error">{error}</p>}
    </Drawer>
  )
}
