import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { BarChart3, CheckCircle2, ClipboardList, Copy, Eye, Pencil, Plus } from 'lucide-react'
import { supabase, isStaff } from '../lib/supabase'
import { useAuth } from '../auth/AuthProvider'
import { useRealtime } from '../lib/realtime'
import { useUI } from '../lib/ui'
import MentionText from '../components/MentionText'
import StoredImg from '../components/StoredImg'
import { audienceLabel, previewPath, statusLabel, surveyUrl, type Survey } from '../lib/surveys'

const fmt = (iso: string) =>
  new Date(iso).toLocaleString('zh-TW', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })

/** 問卷列表：夥伴看到全部（含草稿與回覆數），一般成員看到開放中的問卷 */
export default function Surveys() {
  const { profile } = useAuth()
  const staff = isStaff(profile?.role)
  const navigate = useNavigate()
  const { toast } = useUI()
  const [rows, setRows] = useState<Survey[] | null>(null)
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [done, setDone] = useState<Set<string>>(new Set())

  const load = useCallback(async () => {
    const [s, c, d] = await Promise.all([
      supabase.from('surveys').select('*').order('created_at', { ascending: false }),
      staff ? supabase.rpc('survey_counts') : Promise.resolve({ data: [] }),
      supabase
        .from('survey_respondents')
        .select('survey_id')
        .eq('user_id', profile?.id ?? ''),
    ])
    if (s.error) toast(`${s.error.message}（請先執行 0025 的 SQL）`, 'error')
    setRows((s.data as Survey[]) ?? [])
    const map: Record<string, number> = {}
    for (const r of (c.data as { survey_id: string; responses: number }[]) ?? []) map[r.survey_id] = Number(r.responses)
    setCounts(map)
    setDone(new Set(((d.data as { survey_id: string }[]) ?? []).map((x) => x.survey_id)))
  }, [staff, profile?.id, toast])

  useEffect(() => {
    void load()
  }, [load])
  useRealtime('surveys', load)
  useRealtime('survey_responses', load)

  const create = async () => {
    const { data, error } = await supabase
      .from('surveys')
      .insert({ title: '未命名問卷', questions: [] })
      .select('id')
      .single()
    if (error) return toast(error.message, 'error')
    navigate(`/surveys/${(data as { id: string }).id}`)
  }

  const copy = async (id: string) => {
    await navigator.clipboard.writeText(surveyUrl(id))
    toast('已複製填答連結')
  }

  const closed = (s: Survey) => s.status === 'closed' || (s.closes_at && new Date(s.closes_at).getTime() <= Date.now())

  return (
    <div className="surveys-page">
      <div className="page-head">
        <div>
          <h1>問卷</h1>
          <p className="muted">
            {staff ? '建立問卷收集回饋，結果自動統計、交叉分析，可匯出 CSV。' : '夜城目前開放填寫的問卷。'}
          </p>
        </div>
        {staff && (
          <button onClick={create}>
            <Plus size={16} /> 建立問卷
          </button>
        )}
      </div>

      {rows === null && <div className="skeleton" style={{ height: 200 }} />}
      {rows?.length === 0 && (
        <div className="empty-state">
          <ClipboardList size={28} />
          <strong>{staff ? '還沒有問卷' : '目前沒有開放中的問卷'}</strong>
          {staff && <span>活動回饋、報名意願調查、滿意度、課程評價都可以用問卷收集。</span>}
        </div>
      )}

      <div className="survey-grid">
        {rows?.map((s) => {
          const st = closed(s) && s.status !== 'draft' ? statusLabel.closed : statusLabel[s.status]
          const qn = s.questions.filter((q) => q.type !== 'section').length
          return (
            <article key={s.id} className="survey-card panel">
              <div className="survey-card-head">
                <span className={`tag ${st.tone}`}>{st.label}</span>
                {staff && <small className="muted">{audienceLabel[s.audience]}</small>}
                {s.anonymous && <small className="muted">・匿名</small>}
              </div>
              <h3>{s.title}</h3>
              {s.cover && <StoredImg thumb path={s.cover} className="survey-card-cover" />}
              {s.description && <MentionText className="muted survey-desc" text={s.description} />}
              <div className="survey-meta muted small-text">
                <span>{qn} 題</span>
                {staff && <span>{counts[s.id] ?? 0} 份回覆</span>}
                {s.closes_at && <span>{fmt(s.closes_at)} 截止</span>}
              </div>
              <div className="row-left wrap">
                {staff ? (
                  <>
                    <Link className="button-like primary small" to={`/surveys/${s.id}/results`}>
                      <BarChart3 size={14} /> 結果
                    </Link>
                    <Link className="button-like ghost small" to={`/surveys/${s.id}`}>
                      <Pencil size={14} /> 編輯
                    </Link>
                    {s.status !== 'draft' && (
                      <button className="ghost small" onClick={() => copy(s.id)}>
                        <Copy size={14} /> 連結
                      </button>
                    )}
                    <Link className="button-like ghost small" to={previewPath(s.id)} target="_blank">
                      <Eye size={14} /> 預覽
                    </Link>
                  </>
                ) : done.has(s.id) && s.one_response ? (
                  <span className="pos small-text">
                    <CheckCircle2 size={14} /> 已填寫
                  </span>
                ) : closed(s) ? (
                  <span className="muted small-text">已截止</span>
                ) : (
                  <Link className="button-like primary small" to={`/s/${s.id}`}>
                    填寫問卷
                  </Link>
                )}
              </div>
            </article>
          )
        })}
      </div>
    </div>
  )
}
