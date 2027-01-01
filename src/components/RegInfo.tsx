import type { TicketData } from '../lib/registration'
import MentionText from './MentionText'

/** 報名者看的活動重要資訊，一行一項 */
export default function RegInfo({ notice }: Pick<TicketData, 'notice'>) {
  const lines = (notice ?? '').split('\n').filter((l) => l.trim())
  if (!lines.length) return null
  return (
    <div className="reg-info">
      <strong>活動重要資訊</strong>
      <ul>
        {lines.map((l, i) => (
          <li key={i}>
            <MentionText inline text={l.replace(/^\s*[-*+]\s+/, '')} onTagClick={null} />
          </li>
        ))}
      </ul>
    </div>
  )
}
