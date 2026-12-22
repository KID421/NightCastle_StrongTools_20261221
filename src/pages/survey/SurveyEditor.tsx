import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BarChart3,
  Copy,
  CopyPlus,
  Eye,
  Plus,
  Trash2,
  X,
} from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useUI } from '../../lib/ui'
import { useMembers } from '../../lib/members'
import { useProjects } from '../../lib/projects'
import { moveItem, useDragSort } from '../../lib/dragSort'
import { PHOTO_BUCKET, removeReceipts } from '../../lib/receipts'
import CoverPicker from '../../components/CoverPicker'
import EmojiInput from '../../components/EmojiInput'
import MentionInput from '../../components/MentionInput'
import MentionTextarea from '../../components/MentionTextarea'
import SortHandle from '../../components/SortHandle'
import {
  audienceLabel,
  blankQuestion,
  changeType,
  isChoice,
  newId,
  previewUrl,
  questionTitle,
  questionTypes,
  statusLabel,
  surveyUrl,
  type Audience,
  type Question,
  type QuestionType,
  type Survey,
} from '../../lib/surveys'

const toLocalInput = (iso: string | null) => {
  if (!iso) return ''
  const d = new Date(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

type Draft = Pick<
  Survey,
  'title' | 'description' | 'cover' | 'questions' | 'audience' | 'anonymous' | 'one_response' | 'closes_at' | 'thank_you' | 'is_public' | 'project_id'
>

const pickDraft = (s: Survey): Draft => ({
  title: s.title,
  description: s.description,
  cover: s.cover ?? null,
  questions: s.questions,
  audience: s.audience,
  anonymous: s.anonymous,
  one_response: s.one_response,
  closes_at: s.closes_at,
  thank_you: s.thank_you,
  is_public: s.is_public,
  project_id: s.project_id,
})

/** 問卷編輯器（類 Google 表單） */
export default function SurveyEditor() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const { toast, confirm } = useUI()
  const [survey, setSurvey] = useState<Survey | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [responses, setResponses] = useState(0)
  const [saving, setSaving] = useState(false)
  const [active, setActive] = useState<string | null>(null)
  const allMembers = useMembers(true)
  const { projects } = useProjects()
  // 看得到這份問卷的人才能標記
  const members = useMemo(
    () => (draft?.audience === 'staff' ? allMembers.filter((m) => m.role !== 'guest') : allMembers),
    [allMembers, draft?.audience],
  )
  const sort = useDragSort(draft?.questions.length ?? 0, (from, to) =>
    setDraft((d) => d && { ...d, questions: moveItem(d.questions, from, to) }),
  )

  const load = useCallback(async () => {
    const [{ data, error }, c] = await Promise.all([
      supabase.from('surveys').select('*').eq('id', id).maybeSingle(),
      supabase.from('survey_responses').select('id', { count: 'exact', head: true }).eq('survey_id', id),
    ])
    if (error || !data) {
      toast(error?.message ?? '找不到這份問卷', 'error')
      return navigate('/surveys', { replace: true })
    }
    setSurvey(data as Survey)
    setDraft(pickDraft(data as Survey))
    setResponses(c.count ?? 0)
  }, [id, navigate, toast])

  useEffect(() => {
    void load()
  }, [load])

  const dirty = useMemo(
    () => !!survey && !!draft && JSON.stringify(pickDraft(survey)) !== JSON.stringify(draft),
    [survey, draft],
  )

  // 離開頁面前提醒還沒儲存
  useEffect(() => {
    if (!dirty) return
    const h = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [dirty])

  if (!survey || !draft) return <div className="skeleton" style={{ height: 320 }} />

  const set = (patch: Partial<Draft>) => setDraft((d) => d && { ...d, ...patch })
  const setQ = (qid: string, patch: Partial<Question>) =>
    setDraft((d) => d && { ...d, questions: d.questions.map((q) => (q.id === qid ? { ...q, ...patch } : q)) })
  const replaceQ = (qid: string, next: Question) =>
    set({ questions: draft.questions.map((q) => (q.id === qid ? next : q)) })
  const addQ = (type: QuestionType = 'single', after?: string) => {
    const q = blankQuestion(type)
    const qs = [...draft.questions]
    const i = after ? qs.findIndex((x) => x.id === after) + 1 : qs.length
    qs.splice(i, 0, q)
    set({ questions: qs })
    setActive(q.id)
  }
  const move = (i: number, d: -1 | 1) => {
    const qs = [...draft.questions]
    const j = i + d
    if (j < 0 || j >= qs.length) return
    ;[qs[i], qs[j]] = [qs[j], qs[i]]
    set({ questions: qs })
  }
  const dup = (q: Question) => {
    const copy = { ...q, id: newId(), title: q.title ? `${q.title}（複製）` : '', options: q.options && [...q.options] }
    const qs = [...draft.questions]
    qs.splice(qs.findIndex((x) => x.id === q.id) + 1, 0, copy)
    set({ questions: qs })
    setActive(copy.id)
  }
  const remove = async (q: Question) => {
    if (responses > 0) {
      const ok = await confirm({
        title: `刪除「${questionTitle(q)}」？`,
        body: '已經有人填答，刪除後這題的回答不會再出現在統計裡。',
        danger: true,
        okLabel: '刪除',
      })
      if (!ok) return
    }
    set({ questions: draft.questions.filter((x) => x.id !== q.id) })
  }

  const validate = (): string | null => {
    if (!draft.title.trim()) return '請填寫問卷標題'
    for (const [i, q] of draft.questions.entries()) {
      if (!q.title.trim()) return `第 ${i + 1} 題還沒有題目`
      if (isChoice(q.type)) {
        const opts = (q.options ?? []).map((o) => o.trim()).filter(Boolean)
        if (opts.length < 1) return `「${questionTitle(q)}」至少要有一個選項`
        if (new Set(opts).size !== opts.length) return `「${questionTitle(q)}」有重複的選項`
      }
      if (q.type === 'scale' && (q.min ?? 1) >= (q.max ?? 5)) return `「${questionTitle(q)}」的刻度範圍不正確`
    }
    return null
  }

  /** incomplete：草稿預覽時，題目還沒寫完也先存 */
  const save = async (extra: Partial<Survey> = {}, incomplete = false) => {
    const err = incomplete ? null : validate()
    if (err) {
      toast(err, 'error')
      return false
    }
    setSaving(true)
    const questions = draft.questions.map((q) => ({
      ...q,
      title: q.title.trim(),
      description: q.description?.trim() || undefined,
      options: isChoice(q.type) ? (q.options ?? []).map((o) => o.trim()).filter(Boolean) : undefined,
    }))
    const { data, error } = await supabase
      .from('surveys')
      .update({
        ...draft,
        title: draft.title.trim() || survey.title,
        ...(draft.audience === 'staff' && draft.is_public ? { is_public: false } : {}),
        description: draft.description?.trim() || null,
        thank_you: draft.thank_you?.trim() || null,
        questions,
        ...extra,
      })
      .eq('id', survey.id)
      .select('*')
      .single()
    setSaving(false)
    if (error) {
      toast(error.message, 'error')
      return false
    }
    const next = { ...survey, ...(data as Survey) }
    setSurvey(next)
    // 儲存期間又改了內容就保留，等下次儲存
    setDraft((d) => (d === draft ? pickDraft(next) : d))
    return true
  }

  /** 預覽：先自動儲存，再開新分頁（要在點擊當下開分頁，才不會被瀏覽器擋） */
  const preview = async () => {
    const tab = window.open('', '_blank')
    if (!tab) return toast('瀏覽器擋住了新分頁，請允許這個網站開啟彈出視窗', 'error')
    if (dirty && !(await save({}, survey.status === 'draft'))) return tab.close()
    tab.location.replace(previewUrl(survey.id))
  }

  const publish = async () => {
    if (!draft.questions.some((q) => q.type !== 'section')) return toast('請先新增至少一題', 'error')
    if (await save({ status: 'open' })) {
      await navigator.clipboard.writeText(surveyUrl(survey.id)).catch(() => undefined)
      toast('問卷已開放填寫，填答連結已複製')
    }
  }
  const setStatus = async (status: Survey['status']) => {
    if (await save({ status })) toast(status === 'closed' ? '已結束收集' : '已重新開放填寫')
  }
  const del = async () => {
    const ok = await confirm({
      title: `刪除「${survey.title}」？`,
      body: responses ? `${responses} 份回覆也會一起刪除，無法復原。` : '刪除後無法復原。',
      danger: true,
      okLabel: '刪除',
    })
    if (!ok) return
    const { error } = await supabase.from('surveys').delete().eq('id', survey.id)
    if (error) return toast(error.message, 'error')
    // 圖片一起清掉（只清得掉自己上傳的，失敗不影響刪除）
    const imgs = [survey.cover, draft.cover, ...[...survey.questions, ...draft.questions].map((q) => q.image)]
    void removeReceipts([...new Set(imgs.filter((x): x is string => !!x))], PHOTO_BUCKET).catch(() => undefined)
    toast('已刪除問卷')
    navigate('/surveys')
  }

  const st = statusLabel[survey.status]
  const numbers = new Map<string, number>()
  for (const q of draft.questions) if (q.type !== 'section') numbers.set(q.id, numbers.size + 1)

  return (
    <div className="survey-editor">
      <div className="page-head">
        <div className="row-left wrap">
          <Link to="/surveys" className="icon-btn" aria-label="回到問卷列表">
            <ArrowLeft size={18} />
          </Link>
          <span className={`tag ${st.tone}`}>{st.label}</span>
          <span className="muted small-text">{responses} 份回覆</span>
          {dirty && <span className="warn small-text">尚未儲存</span>}
        </div>
        <div className="row-left wrap">
          <button className="ghost small" onClick={preview} disabled={saving} title="自動儲存並在新分頁打開">
            <Eye size={14} /> 預覽
          </button>
          <Link className="button-like ghost small" to={`/surveys/${survey.id}/results`}>
            <BarChart3 size={14} /> 結果
          </Link>
          {survey.status !== 'draft' && (
            <button
              className="ghost small"
              onClick={() => navigator.clipboard.writeText(surveyUrl(survey.id)).then(() => toast('已複製填答連結'))}
            >
              <Copy size={14} /> 複製連結
            </button>
          )}
          <button
            className="ghost small"
            disabled={!dirty || saving}
            onClick={() => save().then((ok) => ok && toast('已儲存'))}
          >
            {saving ? '儲存中…' : '儲存'}
          </button>
          {survey.status === 'draft' && (
            <button className="small" onClick={publish} disabled={saving}>
              發布問卷
            </button>
          )}
          {survey.status === 'open' && (
            <button className="small" onClick={() => setStatus('closed')} disabled={saving}>
              結束收集
            </button>
          )}
          {survey.status === 'closed' && (
            <button className="small" onClick={() => setStatus('open')} disabled={saving}>
              重新開放
            </button>
          )}
        </div>
      </div>

      <div className="survey-editor-cols">
        <div className="survey-questions" ref={sort.listRef}>
          <div className="panel survey-title-card">
            <EmojiInput
              className="survey-title-input"
              placeholder="問卷標題"
              maxLength={200}
              value={draft.title}
              onValue={(title) => set({ title })}
            />
            <MentionTextarea
              rows={2}
              members={members}
              placeholder="說明（選填）：這份問卷的目的、大約需要幾分鐘…可以用 @ 和 #"
              value={draft.description ?? ''}
              onChange={(description) => set({ description })}
            />
            <ImageSlot
              value={draft.cover}
              folder={`surveys/${survey.id}`}
              label="加上封面圖片"
              onChange={(cover) => set({ cover })}
            />
          </div>

          {responses > 0 && (
            <p className="muted small-text survey-warn">
              已經有 {responses} 份回覆。修改選項文字會讓舊的回答對不上，建議只新增題目或選項。
            </p>
          )}

          {draft.questions.map((q, i) => {
            const isActive = active === q.id
            return (
              <div
                key={q.id}
                data-sort-item
                className={`panel q-card ${sort.itemClass(i)} ${isActive ? 'active' : ''} ${q.type === 'section' ? 'section' : ''}`}
                onFocusCapture={() => setActive(q.id)}
                onClick={() => setActive(q.id)}
              >
                <div className="q-head">
                  <SortHandle {...sort.handleProps(i)} />
                  <span className="q-no">{q.type === 'section' ? '段落' : `Q${numbers.get(q.id)}`}</span>
                  <MentionInput
                    className="q-title"
                    members={members}
                    placeholder={q.type === 'section' ? '段落標題' : '題目'}
                    value={q.title}
                    onChange={(title) => setQ(q.id, { title })}
                  />
                  <select
                    value={q.type}
                    onChange={(e) => replaceQ(q.id, changeType(q, e.target.value as QuestionType))}
                  >
                    {questionTypes.map((t) => (
                      <option key={t.type} value={t.type}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
                {(isActive || q.description) && (
                  <MentionInput
                    className="q-desc"
                    members={members}
                    placeholder="補充說明（選填）"
                    value={q.description ?? ''}
                    onChange={(description) => setQ(q.id, { description })}
                  />
                )}
                {(isActive || q.image) && (
                  <ImageSlot
                    value={q.image}
                    folder={`surveys/${survey.id}`}
                    label="加圖片"
                    onChange={(image) => setQ(q.id, { image: image ?? undefined })}
                  />
                )}

                <QuestionBody q={q} onChange={(patch) => setQ(q.id, patch)} />

                <div className="q-foot">
                  {q.type !== 'section' && (
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={!!q.required}
                        onChange={(e) => setQ(q.id, { required: e.target.checked })}
                      />
                      必填
                    </label>
                  )}
                  <span style={{ flex: 1 }} />
                  <button
                    className="icon-btn"
                    title="上移"
                    aria-label="上移"
                    disabled={i === 0}
                    onClick={() => move(i, -1)}
                  >
                    <ArrowUp size={15} />
                  </button>
                  <button
                    className="icon-btn"
                    title="下移"
                    aria-label="下移"
                    disabled={i === draft.questions.length - 1}
                    onClick={() => move(i, 1)}
                  >
                    <ArrowDown size={15} />
                  </button>
                  <button className="icon-btn" title="複製" aria-label="複製" onClick={() => dup(q)}>
                    <CopyPlus size={15} />
                  </button>
                  <button className="icon-btn" title="刪除" aria-label="刪除" onClick={() => remove(q)}>
                    <Trash2 size={15} />
                  </button>
                </div>
                {isActive && (
                  <div className="q-add-after">
                    <button
                      className="ghost small"
                      onClick={() => addQ(q.type === 'section' ? 'single' : q.type, q.id)}
                    >
                      <Plus size={14} /> 在下面新增一題
                    </button>
                  </div>
                )}
              </div>
            )
          })}

          <div className="q-add panel">
            <span className="muted small-text">新增題目</span>
            <div className="row-left wrap">
              {questionTypes.map((t) => (
                <button key={t.type} className="chip-btn" onClick={() => addQ(t.type)}>
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <aside className="panel survey-settings">
          <h3>設定</h3>
          <span className="prop-label">誰可以填</span>
          <select value={draft.audience} onChange={(e) => set({ audience: e.target.value as Audience })}>
            {(Object.keys(audienceLabel) as Audience[]).map((a) => (
              <option key={a} value={a}>
                {audienceLabel[a]}
              </option>
            ))}
          </select>
          <small className="muted">
            {draft.audience === 'public'
              ? '拿到連結的任何人都能填，適合活動參加者、非 Discord 成員。'
              : draft.audience === 'community'
                ? '需要用 Discord 登入（一般成員以上）。'
                : '只有夥伴與管理員能填。'}
          </small>
          {draft.audience !== 'staff' && (
            <>
              <label className="check">
                <input
                  type="checkbox"
                  checked={!!draft.is_public}
                  onChange={(e) => set({ is_public: e.target.checked })}
                />
                公開到官網
              </label>
              <small className="muted">開放填寫期間，訪客會在官網看到標題、說明與封面，並可點進來填寫。</small>
            </>
          )}
          <label className="check">
            <input type="checkbox" checked={draft.anonymous} onChange={(e) => set({ anonymous: e.target.checked })} />
            匿名（不記錄是誰填的）
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={draft.one_response}
              onChange={(e) => set({ one_response: e.target.checked })}
            />
            每人只能填一次（登入的人）
          </label>
          <span className="prop-label">屬於哪場活動（選填）</span>
          <select value={draft.project_id ?? ''} onChange={(e) => set({ project_id: e.target.value || null })}>
            <option value="">不屬於活動</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <small className="muted">選了之後，結果會放進那場活動的結算報告。</small>
          <span className="prop-label">截止時間（選填）</span>
          <input
            type="datetime-local"
            value={toLocalInput(draft.closes_at)}
            onChange={(e) => set({ closes_at: e.target.value ? new Date(e.target.value).toISOString() : null })}
          />
          <span className="prop-label">送出後顯示的訊息</span>
          <MentionTextarea
            rows={3}
            members={members}
            placeholder="謝謝你的回饋！"
            value={draft.thank_you ?? ''}
            onChange={(thank_you) => set({ thank_you })}
          />
          <hr />
          <button className="ghost small danger" onClick={del}>
            <Trash2 size={14} /> 刪除問卷
          </button>
        </aside>
      </div>
    </div>
  )
}

/** 圖片欄位：沒有圖片時只顯示一顆小按鈕，不佔版面 */
function ImageSlot({
  value,
  folder,
  label,
  onChange,
}: {
  value: string | null | undefined
  folder: string
  label: string
  onChange: (path: string | null) => void
}) {
  return (
    <div className={`image-slot ${value ? '' : 'empty'}`}>
      <CoverPicker value={value ?? null} folder={folder} label={label} onChange={onChange} />
    </div>
  )
}

/** 各題型的設定區 */
function QuestionBody({ q, onChange }: { q: Question; onChange: (p: Partial<Question>) => void }) {
  const sort = useDragSort(q.options?.length ?? 0, (from, to) =>
    onChange({ options: moveItem(q.options ?? [], from, to) }),
  )
  if (isChoice(q.type)) {
    const opts = q.options ?? []
    const setOpt = (i: number, v: string) => onChange({ options: opts.map((o, j) => (j === i ? v : o)) })
    return (
      <div className="q-options" ref={sort.listRef}>
        {opts.map((o, i) => (
          <div key={i} data-sort-item className={`q-option ${sort.itemClass(i)}`}>
            <SortHandle size={14} {...sort.handleProps(i)} />
            <span className={`q-bullet ${q.type}`}>{q.type === 'dropdown' ? `${i + 1}.` : ''}</span>
            <EmojiInput
              value={o}
              placeholder={`選項 ${i + 1}`}
              onValue={(v) => setOpt(i, v)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  const next = [...opts]
                  next.splice(i + 1, 0, '')
                  onChange({ options: next })
                  setTimeout(() => {
                    const el = (e.target as HTMLElement).closest('.q-options')?.querySelectorAll('input')[i + 1]
                    ;(el as HTMLInputElement | undefined)?.focus()
                  })
                }
              }}
              onPaste={(e) => {
                // 貼上多行文字：一行一個選項
                const text = e.clipboardData.getData('text')
                if (!text.includes('\n')) return
                e.preventDefault()
                const lines = text
                  .split(/\r?\n/)
                  .map((l) => l.trim())
                  .filter(Boolean)
                const next = [...opts]
                next.splice(i, 1, ...lines)
                onChange({ options: next })
              }}
            />
            <button
              className="icon-btn"
              aria-label="刪除選項"
              disabled={opts.length <= 1}
              onClick={() => onChange({ options: opts.filter((_, j) => j !== i) })}
            >
              <X size={14} />
            </button>
          </div>
        ))}
        <div className="row-left wrap">
          <button className="ghost small" onClick={() => onChange({ options: [...opts, `選項 ${opts.length + 1}`] })}>
            <Plus size={14} /> 新增選項
          </button>
          {q.type !== 'dropdown' && (
            <label className="check">
              <input
                type="checkbox"
                checked={!!q.allow_other}
                onChange={(e) => onChange({ allow_other: e.target.checked })}
              />
              加上「其他」（可自填）
            </label>
          )}
          {q.type === 'multiple' && (
            <label className="check">
              最多選
              <input
                className="tiny-input"
                inputMode="numeric"
                placeholder="不限"
                value={q.max ?? ''}
                onChange={(e) =>
                  onChange({ max: e.target.value ? Number(e.target.value.replace(/\D/g, '')) || undefined : undefined })
                }
              />
              項
            </label>
          )}
        </div>
        <small className="muted">提示：在選項按 Enter 新增下一個；貼上多行文字會自動拆成多個選項。</small>
      </div>
    )
  }
  if (q.type === 'scale') {
    return (
      <div className="q-scale">
        <select value={q.min ?? 1} onChange={(e) => onChange({ min: Number(e.target.value) })}>
          {[0, 1].map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
        <span className="muted">到</span>
        <select value={q.max ?? 5} onChange={(e) => onChange({ max: Number(e.target.value) })}>
          {[3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
        <input
          placeholder="最低分的說明"
          value={q.min_label ?? ''}
          onChange={(e) => onChange({ min_label: e.target.value })}
        />
        <input
          placeholder="最高分的說明"
          value={q.max_label ?? ''}
          onChange={(e) => onChange({ max_label: e.target.value })}
        />
      </div>
    )
  }
  if (q.type === 'rating') {
    return (
      <div className="q-scale">
        <span className="muted">星星數</span>
        <select value={q.max ?? 5} onChange={(e) => onChange({ max: Number(e.target.value) })}>
          {[3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
        <span className="rating-preview">{'★'.repeat(q.max ?? 5)}</span>
      </div>
    )
  }
  if (q.type === 'nps') {
    return (
      <p className="muted small-text q-hint">
        「你有多大可能把夜城推薦給朋友？」0–10 分。統計時 9–10 分是推薦者、0–6 分是批評者，NPS ＝ 推薦者比例 −
        批評者比例。
      </p>
    )
  }
  if (q.type === 'number') {
    return (
      <div className="q-scale">
        <span className="muted">範圍（選填）</span>
        <input
          className="tiny-input"
          inputMode="decimal"
          placeholder="最小"
          value={q.min ?? ''}
          onChange={(e) => onChange({ min: e.target.value === '' ? undefined : Number(e.target.value) })}
        />
        <span className="muted">～</span>
        <input
          className="tiny-input"
          inputMode="decimal"
          placeholder="最大"
          value={q.max ?? ''}
          onChange={(e) => onChange({ max: e.target.value === '' ? undefined : Number(e.target.value) })}
        />
      </div>
    )
  }
  if (q.type === 'section') return null
  const hint: Record<string, string> = {
    short: '簡短文字回答',
    long: '長段文字回答',
    date: '日期',
    email: 'Email（會檢查格式）',
  }
  return <div className="q-placeholder muted">{hint[q.type]}</div>
}
