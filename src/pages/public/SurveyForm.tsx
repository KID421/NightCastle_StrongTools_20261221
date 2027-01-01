import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { CheckCircle2, Lock, Star } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../auth/AuthProvider'
import MentionText from '../../components/MentionText'
import StoredImg from '../../components/StoredImg'
import { plainText } from '../../lib/markdown'
import { scaleValues, type Answer, type Question } from '../../lib/surveys'
import MdPreview from '../../components/MdPreview'

interface FormData {
  state: 'open' | 'closed' | 'done' | 'draft' | 'login' | 'forbidden'
  id?: string
  title: string
  description?: string | null
  cover?: string | null
  questions?: Question[]
  anonymous?: boolean
  audience?: string
  closes_at?: string | null
  thank_you?: string | null
}

const OTHER = '__other__'

/** 問卷填答頁 #/s/:id（不用登入也能開；需要登入的問卷會請對方登入） */
export default function SurveyForm() {
  const { id = '' } = useParams()
  const [params] = useSearchParams()
  const { session, guestLimited } = useAuth()
  const [form, setForm] = useState<FormData | null>(null)
  const [missing, setMissing] = useState(false)
  const [answers, setAnswers] = useState<Record<string, Answer>>({})
  const [other, setOther] = useState<Record<string, string>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const started = useRef(Date.now())

  useEffect(() => {
    supabase.rpc('survey_form', { p_id: id }).then(({ data, error }) => {
      if (error || !data) return setMissing(true)
      setForm(data as FormData)
      started.current = Date.now()
    })
  }, [id, session?.user.id])

  if (missing) {
    return (
      <div className="public-shell">
        <div className="center-card">
          <h1>找不到這份問卷</h1>
          <p className="muted">問卷可能還沒發布，或網址不完整。</p>
        </div>
      </div>
    )
  }
  if (!form) return <div className="public-shell" />

  const header = (
    <header className="public-brand">
      <img className="brand-mark" src="./icons/logo-64.png" alt="" />
      夜城問卷
    </header>
  )

  // 預覽（?preview=1）：已結束、已填過的問卷也能看，但不會送出
  const preview = form.state === 'draft' || (params.has('preview') && !!form.questions)

  if (!preview && form.state !== 'open' && form.state !== 'draft') {
    const msg = {
      closed: ['這份問卷已經結束', '謝謝你的關注！'],
      done: ['你已經填過這份問卷了', '謝謝你的回饋！'],
      login: guestLimited
        ? ['目前沒有開放填寫', '這份問卷暫時只開放給夜城夥伴。']
        : ['請先登入', '這份問卷開放給夜城成員填寫，請用 Discord 登入後再回來。'],
      forbidden: ['沒有填寫權限', '這份問卷只開放給特定成員。'],
    }[form.state]
    return (
      <div className="public-shell">
        {header}
        <div className="center-card survey-state">
          {form.state === 'done' ? <CheckCircle2 size={32} className="pos" /> : <Lock size={28} className="muted" />}
          <h1>{msg[0]}</h1>
          <p className="muted">{form.title}</p>
          <p className="muted">{msg[1]}</p>
          {form.state === 'login' && !guestLimited && (
            <Link
              className="public-submit as-button"
              to="/login"
              onClick={() => localStorage.setItem('nc_after_login', `/s/${id}`)}
            >
              用 Discord 登入
            </Link>
          )}
        </div>
      </div>
    )
  }

  if (sent) {
    return (
      <div className="public-shell">
        {header}
        <div className="center-card survey-state">
          <CheckCircle2 size={36} className="pos" />
          <h1>已送出</h1>
          <MentionText text={form.thank_you || '謝謝你的回饋！'} onTagClick={null} />
        </div>
      </div>
    )
  }

  const qs = form.questions ?? []

  const setA = (qid: string, v: Answer) => {
    setAnswers((a) => ({ ...a, [qid]: v }))
    setErrors((e) => {
      const { [qid]: _, ...rest } = e
      return rest
    })
  }

  // 「其他」：存成「其他：內容」
  const finalAnswers = () => {
    const out: Record<string, Answer> = {}
    for (const q of qs) {
      let v = answers[q.id]
      if (v === undefined || v === '') continue
      if (q.type === 'single' && v === OTHER) v = other[q.id]?.trim() ? `其他：${other[q.id].trim()}` : ''
      if (q.type === 'multiple' && Array.isArray(v))
        v = v.map((x) => (x === OTHER ? (other[q.id]?.trim() ? `其他：${other[q.id].trim()}` : '') : x)).filter(Boolean)
      if (v === '' || (Array.isArray(v) && !v.length)) continue
      out[q.id] = v
    }
    return out
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    const out = finalAnswers()
    const errs: Record<string, string> = {}
    for (const q of qs) {
      if (q.type === 'section') continue
      const v = out[q.id]
      if (q.required && (v === undefined || v === '')) errs[q.id] = '這題必填'
      if (q.type === 'email' && typeof v === 'string' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v))
        errs[q.id] = 'Email 格式不正確'
      if (q.type === 'multiple' && q.max && Array.isArray(v) && v.length > q.max) errs[q.id] = `最多選 ${q.max} 項`
      if (q.type === 'number' && v !== undefined) {
        const n = Number(v)
        if (!Number.isFinite(n)) errs[q.id] = '請填數字'
        else if ((q.min !== undefined && n < q.min) || (q.max !== undefined && n > q.max))
          errs[q.id] = `請填 ${q.min ?? ''}～${q.max ?? ''} 之間`
      }
    }
    setErrors(errs)
    if (Object.keys(errs).length) {
      const first = qs.find((q) => errs[q.id])
      document.getElementById(`q-${first?.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      return
    }
    if (preview) return setError('這是預覽，不會送出回答')
    setBusy(true)
    const { error } = await supabase.rpc('submit_survey', {
      p_id: id,
      p_answers: out,
      p_duration: Math.round((Date.now() - started.current) / 1000),
    })
    setBusy(false)
    if (error) return setError(plainText(error.message))
    setSent(true)
    window.scrollTo({ top: 0 })
  }

  const answeredCount = qs.filter(
    (q) => q.type !== 'section' && answers[q.id] !== undefined && answers[q.id] !== '',
  ).length
  const total = qs.filter((q) => q.type !== 'section').length
  const numbers = new Map<string, number>()
  for (const q of qs) if (q.type !== 'section') numbers.set(q.id, numbers.size + 1)

  return (
    <div className="public-shell">
      {header}
      <form className="survey-form" onSubmit={submit} noValidate>
        {preview && <div className="survey-preview-banner">預覽模式：{form.state === 'draft' ? '問卷還沒發布，' : ''}回答不會送出</div>}
        {form.cover && <StoredImg path={form.cover} className="survey-cover" />}
        <div className="survey-form-head">
          <h1>{form.title}</h1>
          {form.description && <MentionText className="muted" text={form.description} onTagClick={null} />}
          <p className="small-text muted">
            {form.anonymous ? '匿名問卷，不會記錄你是誰。' : session ? '會記錄你的 Discord 名稱。' : ''}
            {form.closes_at &&
              ` ${new Date(form.closes_at).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })} 截止。`}
            {qs.some((q) => q.required) && <span className="neg"> * 為必填</span>}
          </p>
        </div>
        <div className="survey-progress" aria-hidden>
          <div style={{ width: `${total ? (answeredCount / total) * 100 : 0}%` }} />
        </div>

        {qs.map((q) => {
          if (q.type === 'section') {
            return (
              <div key={q.id} className="survey-section">
                <h2>
                  <MentionText inline text={q.title} onTagClick={null} />
                </h2>
                {q.description && <MentionText className="muted" text={q.description} onTagClick={null} />}
                {q.image && <StoredImg path={q.image} className="survey-img" />}
              </div>
            )
          }
          return (
            <fieldset key={q.id} id={`q-${q.id}`} className={`survey-q ${errors[q.id] ? 'has-error' : ''}`}>
              <legend>
                <span className="muted">{numbers.get(q.id)}.</span>{' '}
                <MentionText inline text={q.title || '（未命名題目）'} onTagClick={null} />
                {q.required && <span className="neg"> *</span>}
              </legend>
              {q.description && <MentionText className="muted small-text" text={q.description} onTagClick={null} />}
              {q.image && <StoredImg path={q.image} className="survey-img" />}
              <AnswerInput
                q={q}
                value={answers[q.id]}
                other={other[q.id] ?? ''}
                onOther={(v) => setOther((o) => ({ ...o, [q.id]: v }))}
                onChange={(v) => setA(q.id, v)}
              />
              {errors[q.id] && <p className="error small-text">{errors[q.id]}</p>}
            </fieldset>
          )
        })}

        {error && <p className="error">{error}</p>}
        <button type="submit" className="public-submit" disabled={busy}>
          {busy ? '送出中…' : '送出'}
        </button>
      </form>
    </div>
  )
}

function AnswerInput({
  q,
  value,
  other,
  onOther,
  onChange,
}: {
  q: Question
  value: Answer | undefined
  other: string
  onOther: (v: string) => void
  onChange: (v: Answer) => void
}) {
  const opts = q.options ?? []
  if (q.type === 'single') {
    return (
      <div className="survey-choices">
        {[...opts, ...(q.allow_other ? [OTHER] : [])].map((o) => (
          <label key={o} className={`survey-choice ${value === o ? 'on' : ''}`}>
            <input type="radio" name={q.id} checked={value === o} onChange={() => onChange(o)} />
            {o === OTHER ? (
              <>
                其他：
                <input
                  className="other-input"
                  value={other}
                  onFocus={() => onChange(OTHER)}
                  onChange={(e) => onOther(e.target.value)}
                />
              </>
            ) : (
              o
            )}
          </label>
        ))}
      </div>
    )
  }
  if (q.type === 'multiple') {
    const list = Array.isArray(value) ? value : []
    const full = !!q.max && list.length >= q.max
    const toggle = (o: string) => {
      if (list.includes(o)) return onChange(list.filter((x) => x !== o))
      if (!full) onChange([...list, o])
    }
    return (
      <div className="survey-choices">
        {q.max && <small className="muted">最多選 {q.max} 項</small>}
        {[...opts, ...(q.allow_other ? [OTHER] : [])].map((o) => (
          <label
            key={o}
            className={`survey-choice ${list.includes(o) ? 'on' : ''} ${full && !list.includes(o) ? 'disabled' : ''}`}
          >
            <input
              type="checkbox"
              checked={list.includes(o)}
              disabled={full && !list.includes(o)}
              onChange={() => toggle(o)}
            />
            {o === OTHER ? (
              <>
                其他：
                <input
                  className="other-input"
                  value={other}
                  onFocus={() => !list.includes(OTHER) && onChange([...list, OTHER])}
                  onChange={(e) => onOther(e.target.value)}
                />
              </>
            ) : (
              o
            )}
          </label>
        ))}
      </div>
    )
  }
  if (q.type === 'dropdown') {
    return (
      <select value={typeof value === 'string' ? value : ''} onChange={(e) => onChange(e.target.value)}>
        <option value="">請選擇</option>
        {opts.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    )
  }
  if (q.type === 'scale' || q.type === 'nps') {
    const vals = scaleValues(q)
    return (
      <div className="survey-scale-wrap">
        <div className={`survey-scale ${q.type}`} role="radiogroup">
          {vals.map((v) => (
            <button
              type="button"
              key={v}
              role="radio"
              aria-checked={value === v}
              className={value === v ? 'on' : ''}
              onClick={() => onChange(v)}
            >
              {v}
            </button>
          ))}
        </div>
        <div className="survey-scale-labels muted small-text">
          <span>{q.type === 'nps' ? '完全不可能' : q.min_label}</span>
          <span>{q.type === 'nps' ? '非常可能' : q.max_label}</span>
        </div>
      </div>
    )
  }
  if (q.type === 'rating') {
    const n = typeof value === 'number' ? value : 0
    return (
      <div className="survey-stars" role="radiogroup">
        {scaleValues(q).map((v) => (
          <button
            type="button"
            key={v}
            role="radio"
            aria-checked={n === v}
            aria-label={`${v} 顆星`}
            className={v <= n ? 'on' : ''}
            onClick={() => onChange(v)}
          >
            <Star size={28} />
          </button>
        ))}
      </div>
    )
  }
  if (q.type === 'long') {
    return (
      <>
        <textarea
          rows={4}
          maxLength={5000}
          value={typeof value === 'string' ? value : ''}
          onChange={(e) => onChange(e.target.value)}
        />
        <MdPreview text={typeof value === 'string' ? value : ''} />
      </>
    )
  }
  if (q.type === 'number') {
    return (
      <input
        inputMode="decimal"
        value={value === undefined ? '' : String(value)}
        onChange={(e) => onChange(e.target.value === '' ? '' : e.target.value)}
      />
    )
  }
  return (
    <input
      type={q.type === 'date' ? 'date' : q.type === 'email' ? 'email' : 'text'}
      maxLength={500}
      value={typeof value === 'string' ? value : ''}
      onChange={(e) => onChange(e.target.value)}
    />
  )
}
