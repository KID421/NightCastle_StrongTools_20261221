import { Fragment } from 'react'
import type { TicketData } from '../lib/registration'

/** 報名者看的活動重要資訊，以及自己報名時填的回答 */
export default function RegInfo({ notice, answers }: Pick<TicketData, 'notice' | 'answers'>) {
  const lines = (notice ?? '').split('\n').filter((l) => l.trim())
  if (!lines.length && !answers?.length) return null
  return (
    <div className="reg-info">
      {lines.length > 0 && (
        <>
          <strong>活動重要資訊</strong>
          <ul>
            {lines.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
        </>
      )}
      {!!answers?.length && (
        <>
          <strong>你填的資料</strong>
          <dl>
            {answers.map((a, i) => (
              <Fragment key={i}>
                <dt>{a.label}</dt>
                <dd>{a.value}</dd>
              </Fragment>
            ))}
          </dl>
        </>
      )}
    </div>
  )
}
