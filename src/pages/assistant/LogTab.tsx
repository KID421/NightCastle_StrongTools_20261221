import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { FilePlus2, ThumbsDown, ThumbsUp } from 'lucide-react'
import { aiAudiences, type AiQuestion } from '../../lib/assistant'
import { formatDateTime } from '../../lib/date'
import { supabase } from '../../lib/supabase'
import AnswerText from './AnswerText'

const status = { pending: '沒有完成', answered: '已回答', unanswered: '沒有資料', failed: 'AI 沒有回應' }

/** 大家問了什麼：找出 AI 答不出來的問題，補上資料 */
export default function LogTab() {
  const [, setParams] = useSearchParams()
  const [only, setOnly] = useState(true)
  const [list, setList] = useState<AiQuestion[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let stale = false
    void supabase.rpc('ai_question_log', { p_only_unanswered: only }).then(({ data, error }) => {
      if (stale) return
      setError(error?.message ?? null)
      setList((data as AiQuestion[] | null) ?? [])
    })
    return () => {
      stale = true
    }
  }, [only])

  return (
    <>
      <div className="toolbar">
        <div className="seg">
          <button className={only ? 'on' : ''} aria-pressed={only} onClick={() => setOnly(true)}>
            需要補資料
          </button>
          <button className={only ? '' : 'on'} aria-pressed={!only} onClick={() => setOnly(false)}>
            全部
          </button>
        </div>
        <span className="muted small-text">最近 100 題，保留 90 天，不顯示是誰問的</span>
      </div>
      {error && <p className="error">讀取失敗：{error}</p>}
      {!list && !error && <div className="skeleton" style={{ height: 200 }} />}
      {list?.length === 0 && !error && (
        <div className="empty-state">{only ? '目前沒有答不出來或被按「沒幫助」的問題' : '還沒有人提問'}</div>
      )}
      <ul className="ai-docs">
        {list?.map((q) => (
          <li key={q.id}>
            <details>
              <summary>
                <strong>{q.question}</strong> <span className={`chip ${q.status === 'answered' ? '' : 'due today'}`}>{status[q.status]}</span>
                {q.feedback === 1 && <ThumbsUp size={14} className="pos" aria-label="有幫助" />}
                {q.feedback === -1 && <ThumbsDown size={14} className="neg" aria-label="沒幫助" />}
                <small className="muted">
                  {formatDateTime(q.created_at)}・可用資料：{aiAudiences[q.audience]}
                  {q.sources.length > 0 && `・參考：${q.sources.join('、')}`}
                </small>
              </summary>
              {q.answer && <AnswerText text={q.answer} />}
            </details>
            <button className="ghost small" onClick={() => setParams({ tab: 'docs', q: q.question, for: q.audience })}>
              <FilePlus2 size={14} /> 補資料
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}
