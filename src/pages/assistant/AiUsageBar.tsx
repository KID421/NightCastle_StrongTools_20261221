import { aiStop, type AiUsage } from '../../lib/assistant'
import { formatDateTime } from '../../lib/date'

/** 今天的 AI 用量與上限，用完時說明什麼時候恢復。工具人 AI 和寵物聊天共用 */
export default function AiUsageBar({ usage }: { usage: AiUsage }) {
  const { total_used: used, total_limit: limit, paused_until: until } = usage
  const stop = aiStop(usage)
  const pct = limit ? Math.min(100, ((used ?? 0) / limit) * 100) : 0
  const why = {
    disabled: '管理員暫停了工具人 AI。',
    provider: `免費 AI 額度用完了，AI 功能停用到 ${until ? formatDateTime(until) : '額度恢復'}。`,
    site: '今天全站的 AI 額度用完了，AI 功能停用到午夜 12 點（台灣時間）。',
    personal: '你今天的題數用完了，午夜 12 點（台灣時間）後可以再問。',
  }

  return (
    <div className="ai-usage">
      <p className="muted">
        {limit != null && (
          <span>
            今天全站已用 {used ?? 0} / {limit} 題
          </span>
        )}
        {usage.limit !== null && (
          <span>
            你已用 {usage.used} / {usage.limit} 題
          </span>
        )}
      </p>
      {limit != null && (
        <div className="meter-track" role="progressbar" aria-label="今天全站的 AI 用量" aria-valuemin={0} aria-valuemax={limit} aria-valuenow={Math.min(used ?? 0, limit)}>
          <div className={`meter-fill ${pct >= 100 ? 'over' : pct >= 80 ? 'warn' : ''}`} style={{ width: `${pct}%` }} />
        </div>
      )}
      {stop && (
        <p className="ai-stop" role="status">
          {why[stop]}
        </p>
      )}
    </div>
  )
}
