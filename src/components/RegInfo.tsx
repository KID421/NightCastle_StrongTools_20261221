import type { TicketData } from '../lib/registration'

/** 報名者看的活動重要資訊，一行一項 */
export default function RegInfo({ notice }: Pick<TicketData, 'notice'>) {
  const lines = (notice ?? '').split('\n').filter((l) => l.trim())
  if (!lines.length) return null
  return (
    <div className="reg-info">
      <strong>活動重要資訊</strong>
      <ul>
        {lines.map((l, i) => (
          <li key={i}>{l}</li>
        ))}
      </ul>
    </div>
  )
}
