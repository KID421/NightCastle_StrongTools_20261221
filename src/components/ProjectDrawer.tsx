import { useRef, useState, type FormEvent } from 'react'
import { Plus, Trash2, X } from 'lucide-react'
import { supabase, type BudgetLine, type Profile, type Project, type ProjectStatus } from '../lib/supabase'
import { projectStatuses } from '../lib/projects'
import { eventColors } from '../lib/colors'
import { twd } from '../lib/date'
import Drawer from './Drawer'
import MemberPicker from './MemberPicker'
import EmojiPicker from './EmojiPicker'
import MentionTextarea from './MentionTextarea'
import CoverPicker from './CoverPicker'
import EventPhotosField from './EventPhotosField'
import { isStaticPhoto } from '../lib/eventPhotos'
import { PHOTO_BUCKET, removeReceipts } from '../lib/receipts'
import { projectLeads } from '../lib/todo'
import MdPreview from './MdPreview'

interface LineDraft {
  id?: string
  category: string
  amount: string
}

export default function ProjectDrawer({
  project,
  lines,
  members,
  isAdmin,
  onClose,
  onSaved,
  onDelete,
}: {
  project: Partial<Project>
  lines: BudgetLine[]
  members: Profile[]
  isAdmin: boolean
  onClose: () => void
  onSaved: (id: string, msg: string) => void
  onDelete?: () => void
}) {
  const [name, setName] = useState(project.name ?? '')
  const [status, setStatus] = useState<ProjectStatus>(project.status ?? 'planning')
  const [startsOn, setStartsOn] = useState(project.starts_on ?? '')
  const [endsOn, setEndsOn] = useState(project.ends_on ?? '')
  const [startsTime, setStartsTime] = useState(project.starts_time?.slice(0, 5) ?? '')
  const [endsTime, setEndsTime] = useState(project.ends_time?.slice(0, 5) ?? '')
  const [location, setLocation] = useState(project.location ?? '')
  const [locationUrl, setLocationUrl] = useState(project.location_url ?? '')
  const [color, setColor] = useState(project.color ?? 'violet')
  const [leadIds, setLeadIds] = useState<string[]>(projectLeads(project))
  const nameRef = useRef<HTMLInputElement>(null)
  // 新專案先產生 ID，封面可以在儲存前就上傳
  const [id] = useState(() => project.id ?? crypto.randomUUID())
  const [isPublic, setIsPublic] = useState(project.is_public ?? false)
  const [summary, setSummary] = useState(project.public_summary ?? '')
  const [cover, setCover] = useState<string | null>(project.cover ?? null)
  const [photos, setPhotos] = useState<string[]>(project.photos ?? [])
  const [uploading, setUploading] = useState(false)
  const uploaded = useRef<string[]>([])
  const [jam, setJam] = useState(project.jam_enabled ?? false)
  const [budget, setBudget] = useState(project.budget ? String(project.budget) : '')
  const [desc, setDesc] = useState(project.description ?? '')
  const [rows, setRows] = useState<LineDraft[]>(
    lines.map((l) => ({ id: l.id, category: l.category, amount: String(l.amount) })),
  )
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const lineTotal = rows.reduce((s, r) => s + (Number(r.amount) || 0), 0)
  const hasLines = rows.some((r) => r.category.trim())

  const setRow = (i: number, patch: Partial<LineDraft>) =>
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)))

  /** 刪掉沒有用到的活動圖片檔；刪不掉（例如別人上傳的）不影響存檔 */
  const cleanPhotos = (paths: string[]) => {
    const files = paths.filter((p) => !isStaticPhoto(p))
    if (files.length) void removeReceipts(files, PHOTO_BUCKET).catch(() => undefined)
  }
  const close = () => {
    // 儲存中關掉面板時，圖片可能已經存進活動，不能刪
    if (!saving) cleanPhotos(uploaded.current)
    onClose()
  }

  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (uploading) return setError('圖片還在上傳，請稍候再儲存')
    if (!name.trim()) return setError('請輸入活動名稱')
    if (startsOn && endsOn && endsOn < startsOn) return setError('結束日不能早於開始日')
    if (locationUrl.trim() && !/^https?:\/\//.test(locationUrl.trim()))
      return setError('地圖連結要以 https:// 開頭，請貼上 Google 地圖的分享連結')
    const cats = rows.map((r) => r.category.trim()).filter(Boolean)
    if (new Set(cats).size !== cats.length) return setError('預算分類有重複')
    setSaving(true)
    const row = {
      name: name.trim(),
      status,
      starts_on: startsOn || null,
      ends_on: endsOn || startsOn || null,
      starts_time: startsTime || null,
      ends_time: endsTime || null,
      location: location.trim() || null,
      location_url: locationUrl.trim() || null,
      color,
      lead_id: leadIds[0] ?? null,
      lead_ids: leadIds,
      budget: hasLines ? lineTotal : Math.round(Number(budget) || 0),
      description: desc.trim() || null,
      is_public: isPublic,
      public_summary: summary.trim() || null,
      cover,
      jam_enabled: jam,
      // 沒動到圖片就不送，還沒執行 0075 時一樣能存檔
      ...(project.photos || photos.length ? { photos } : {}),
    }
    const res = project.id
      ? await supabase.from('projects').update(row).eq('id', project.id).select('id').single()
      : await supabase
          .from('projects')
          .insert({ ...row, id })
          .select('id')
          .single()
    if (res.error) {
      setSaving(false)
      return setError(res.error.code === '23505' ? '已經有同名的活動專案' : res.error.message)
    }

    cleanPhotos([...new Set([...(project.photos ?? []), ...uploaded.current])].filter((p) => !photos.includes(p)))
    uploaded.current = []

    // 同步分類預算：刪掉移除的，其餘以 (專案, 分類) upsert
    const keep = rows.filter((r) => r.category.trim())
    // 分類改名視為刪舊建新
    const removed = lines.filter((l) => !keep.some((r) => r.id === l.id && r.category.trim() === l.category))
    if (removed.length) {
      const del = await supabase
        .from('project_budget_lines')
        .delete()
        .in(
          'id',
          removed.map((l) => l.id),
        )
      if (del.error) return (setSaving(false), setError(del.error.message))
    }
    if (keep.length) {
      const up = await supabase.from('project_budget_lines').upsert(
        keep.map((r, i) => ({
          project_id: id,
          category: r.category.trim(),
          amount: Math.round(Number(r.amount) || 0),
          sort: i,
        })),
        { onConflict: 'project_id,category' },
      )
      if (up.error) return (setSaving(false), setError(up.error.message))
    }
    setSaving(false)
    onSaved(id, project.id ? '已更新活動專案' : '已建立活動專案')
  }

  return (
    <Drawer
      title={project.id ? '編輯活動專案' : '新增活動專案'}
      onClose={close}
      footer={
        <>
          {project.id && isAdmin && onDelete && (
            <button className="ghost danger" type="button" onClick={onDelete}>
              <Trash2 size={15} /> 刪除
            </button>
          )}
          <span style={{ flex: 1 }} />
          <button className="ghost" type="button" onClick={close}>
            取消
          </button>
          <button type="submit" form="project-form" disabled={saving || uploading}>
            {saving ? '儲存中…' : uploading ? '圖片上傳中…' : '儲存'}
          </button>
        </>
      }
    >
      <form id="project-form" className="txn-form" onSubmit={save}>
        <div className="with-emoji">
          <input
            ref={nameRef}
            className="title-input"
            autoFocus={!project.id}
            placeholder="活動名稱，例：宜蘭 Game Jam 2027"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <EmojiPicker size={18} target={nameRef} value={name} onInsert={setName} />
        </div>

        <div className="props">
          <span className="prop-label">狀態</span>
          <div className="seg">
            {projectStatuses.map((s) => (
              <button
                type="button"
                key={s.value}
                className={status === s.value ? 'on' : ''}
                onClick={() => setStatus(s.value)}
              >
                <span className="status-dot" style={{ background: s.color }} /> {s.label}
              </button>
            ))}
          </div>
          <span className="prop-label">日期</span>
          <div className="row-left wrap">
            <input
              type="date"
              value={startsOn}
              onChange={(e) => {
                setStartsOn(e.target.value)
                if (!endsOn || endsOn < e.target.value) setEndsOn(e.target.value)
              }}
            />
            <span className="muted">至</span>
            <input type="date" min={startsOn} value={endsOn} onChange={(e) => setEndsOn(e.target.value)} />
          </div>
          <span className="prop-label">時間</span>
          <div className="date-range" title="選填，會顯示在報名者的票券上">
            <input type="time" aria-label="開始時間" value={startsTime} onChange={(e) => setStartsTime(e.target.value)} />
            <span className="muted">至</span>
            <input type="time" aria-label="結束時間" value={endsTime} onChange={(e) => setEndsTime(e.target.value)} />
          </div>
          <span className="prop-label">地點</span>
          <input placeholder="例：宜蘭包棟民宿" value={location} onChange={(e) => setLocation(e.target.value)} />
          <span className="prop-label">地圖連結</span>
          <input
            type="url"
            placeholder="貼上 Google 地圖的分享連結"
            value={locationUrl}
            onChange={(e) => setLocationUrl(e.target.value)}
          />
          <span className="prop-label">負責人</span>
          <MemberPicker members={members} value={leadIds} onChange={setLeadIds} placeholder="未指定" />
          <span className="prop-label">顏色</span>
          <div className="swatches small" role="radiogroup" aria-label="顏色">
            {eventColors.map((c) => (
              <button
                type="button"
                key={c.key}
                title={c.label}
                aria-label={c.label}
                aria-checked={color === c.key}
                role="radio"
                className={`swatch ${color === c.key ? 'on' : ''}`}
                style={{ background: c.hex }}
                onClick={() => setColor(c.key)}
              />
            ))}
          </div>
        </div>

        <div className="section-head tight">
          <h3>預算</h3>
          <span className="muted small-text">
            {hasLines ? `分類合計 ${twd(lineTotal)}` : '可只填總預算，或依分類編列'}
          </span>
        </div>
        {!hasLines && (
          <label className="amount-input">
            <span>NT$</span>
            <input
              inputMode="numeric"
              placeholder="總預算"
              value={budget}
              onChange={(e) => setBudget(e.target.value.replace(/[^\d]/g, ''))}
            />
          </label>
        )}
        <div className="budget-lines">
          {rows.map((r, i) => (
            <div key={r.id ?? `n${i}`} className="budget-line">
              <input
                placeholder="分類，例：住宿"
                list="budget-cats"
                value={r.category}
                onChange={(e) => setRow(i, { category: e.target.value })}
              />
              <input
                inputMode="numeric"
                placeholder="金額"
                value={r.amount}
                onChange={(e) => setRow(i, { amount: e.target.value.replace(/[^\d]/g, '') })}
              />
              <button
                type="button"
                className="icon-btn"
                aria-label="移除這個分類"
                onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}
              >
                <X size={14} />
              </button>
            </div>
          ))}
          <datalist id="budget-cats">
            {['場地', '餐飲', '交通', '住宿', '器材', '獎品', '行銷', '雜支'].map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <button
            type="button"
            className="ghost small"
            onClick={() => setRows((rs) => [...rs, { category: '', amount: '' }])}
          >
            <Plus size={14} /> 新增預算分類
          </button>
        </div>

        <span className="prop-label">說明</span>
        <MentionTextarea
          value={desc}
          members={members}
          rows={4}
          placeholder="活動目標、人數、注意事項…（@ 標記夥伴、# 加標籤）"
          onChange={setDesc}
        />

        <EventPhotosField
          folder={`${id}/event`}
          paths={photos}
          onChange={setPhotos}
          onUploaded={(p) => uploaded.current.push(p)}
          onBusy={setUploading}
        />

        <div className="section-head tight">
          <h3>官網與工具</h3>
        </div>
        <div className="settings-row">
          <div className="settings-text">
            <strong>公開到官網</strong>
            <small className="muted">訪客可以在官網看到這個活動的介紹、報名連結與公開的活動回顧</small>
          </div>
          <label className="switch">
            <input type="checkbox" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} />
            <span />
          </label>
        </div>
        {isPublic && (
          <>
            <span className="prop-label">官網簡介</span>
            <textarea
              rows={3}
              maxLength={300}
              placeholder="一兩句話介紹這個活動（會顯示在官網卡片上）"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
            />
            <MdPreview text={summary} />
            <span className="prop-label">封面</span>
            <CoverPicker value={cover} folder={`${id}/cover`} onChange={setCover} />
          </>
        )}
        <div className="settings-row">
          <div className="settings-text">
            <strong>Game Jam 工具</strong>
            <small className="muted">開啟後多一個分頁：主題投票、組隊、作品提交、評審計分、倒數大螢幕</small>
          </div>
          <label className="switch">
            <input type="checkbox" checked={jam} onChange={(e) => setJam(e.target.checked)} />
            <span />
          </label>
        </div>
        {error && <p className="error">{error}</p>}
      </form>
    </Drawer>
  )
}
