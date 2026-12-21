import { useState, type FormEvent } from 'react'
import { supabase, type CalendarEvent } from '../lib/supabase'
import { eventColors } from '../lib/colors'
import { ymd } from '../lib/date'

export interface EventDraft {
  id?: string
  title: string
  description: string
  location: string
  color: string
  allDay: boolean
  startDate: string
  startTime: string
  endDate: string
  endTime: string
}

const hm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`

export function draftFromEvent(ev: CalendarEvent): EventDraft {
  const s = new Date(ev.starts_at)
  const e = ev.ends_at ? new Date(ev.ends_at) : s
  return {
    id: ev.id,
    title: ev.title,
    description: ev.description ?? '',
    location: ev.location ?? '',
    color: ev.color,
    allDay: ev.all_day,
    startDate: ymd(s),
    startTime: hm(s),
    endDate: ymd(e),
    endTime: ev.ends_at ? hm(e) : hm(new Date(s.getTime() + 3600_000)),
  }
}

export function newDraft(startDate: string, endDate = startDate): EventDraft {
  const multi = startDate !== endDate
  return {
    title: '',
    description: '',
    location: '',
    color: 'violet',
    allDay: multi,
    startDate,
    startTime: '19:00',
    endDate,
    endTime: '21:00',
  }
}

interface Props {
  draft: EventDraft
  onClose: () => void
  onSaved: () => void
}

export default function EventDialog({ draft, onClose, onSaved }: Props) {
  const [d, setD] = useState(draft)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const set = <K extends keyof EventDraft>(k: K, v: EventDraft[K]) => setD((p) => ({ ...p, [k]: v }))

  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (!d.title.trim()) return setError('請輸入標題')
    // 全天：存當地 00:00；結束日為「包含」的最後一天
    const start = new Date(`${d.startDate}T${d.allDay ? '00:00' : d.startTime}`)
    const end = new Date(`${d.endDate}T${d.allDay ? '00:00' : d.endTime}`)
    if (end < start) return setError('結束時間不能早於開始時間')
    setSaving(true)
    const row = {
      title: d.title.trim(),
      description: d.description.trim() || null,
      location: d.location.trim() || null,
      color: d.color,
      all_day: d.allDay,
      starts_at: start.toISOString(),
      ends_at: end.toISOString(),
    }
    const { error } = d.id
      ? await supabase.from('calendar_events').update(row).eq('id', d.id)
      : await supabase.from('calendar_events').insert(row)
    setSaving(false)
    if (error) return setError(error.message)
    onSaved()
  }

  const remove = async () => {
    if (!d.id || !confirm('確定刪除這個活動？')) return
    const { error } = await supabase.from('calendar_events').delete().eq('id', d.id)
    if (error) return setError(error.message)
    onSaved()
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <form className="modal" onMouseDown={(e) => e.stopPropagation()} onSubmit={save}>
        <input
          className="modal-title"
          autoFocus
          placeholder="新增標題"
          value={d.title}
          onChange={(e) => set('title', e.target.value)}
        />

        <label className="check">
          <input type="checkbox" checked={d.allDay} onChange={(e) => set('allDay', e.target.checked)} />
          全天
        </label>

        <div className="range">
          <div className="range-row">
            <span className="muted">開始</span>
            <input
              type="date"
              value={d.startDate}
              onChange={(e) => {
                const v = e.target.value
                setD((p) => ({ ...p, startDate: v, endDate: p.endDate < v ? v : p.endDate }))
              }}
            />
            {!d.allDay && (
              <input type="time" value={d.startTime} onChange={(e) => set('startTime', e.target.value)} />
            )}
          </div>
          <div className="range-row">
            <span className="muted">結束</span>
            <input
              type="date"
              min={d.startDate}
              value={d.endDate}
              onChange={(e) => set('endDate', e.target.value)}
            />
            {!d.allDay && (
              <input type="time" value={d.endTime} onChange={(e) => set('endTime', e.target.value)} />
            )}
          </div>
        </div>

        <input placeholder="地點" value={d.location} onChange={(e) => set('location', e.target.value)} />
        <textarea
          placeholder="說明"
          rows={3}
          value={d.description}
          onChange={(e) => set('description', e.target.value)}
        />

        <div className="swatches" role="radiogroup" aria-label="顏色">
          {eventColors.map((c) => (
            <button
              type="button"
              key={c.key}
              title={c.label}
              aria-label={c.label}
              aria-checked={d.color === c.key}
              role="radio"
              className={`swatch ${d.color === c.key ? 'on' : ''}`}
              style={{ background: c.hex }}
              onClick={() => set('color', c.key)}
            />
          ))}
        </div>

        {error && <p className="error">{error}</p>}

        <div className="modal-actions">
          {d.id && (
            <button type="button" className="ghost danger" onClick={remove}>
              刪除
            </button>
          )}
          <span style={{ flex: 1 }} />
          <button type="button" className="ghost" onClick={onClose}>
            取消
          </button>
          <button type="submit" disabled={saving}>
            {saving ? '儲存中…' : '儲存'}
          </button>
        </div>
      </form>
    </div>
  )
}
