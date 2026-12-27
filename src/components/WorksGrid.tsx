import { useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Gamepad2 } from 'lucide-react'
import { PHOTO_BUCKET, useSignedUrls } from '../lib/receipts'
import { workPlatforms, type WorkSummary } from '../lib/works'

function Chips({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: string[]
  value: string | null
  onChange: (v: string | null) => void
}) {
  if (options.length < 2) return null
  return (
    <div className="work-filter" role="group" aria-label={`依${label}篩選`}>
      <small className="muted">{label}</small>
      {[null, ...options].map((o) => (
        <button key={o ?? ''} className={`small ${o === value ? '' : 'ghost'}`} aria-pressed={o === value} onClick={() => onChange(o)}>
          {o ?? '全部'}
        </button>
      ))}
    </div>
  )
}

/** 作品卡片牆，平台與官網共用。filter：有兩種以上的平台或活動時顯示篩選 */
export default function WorksGrid<T extends WorkSummary>({
  works,
  linkTo,
  badge,
  filter,
}: {
  works: T[]
  linkTo: (w: T) => string
  badge?: (w: T) => ReactNode
  filter?: boolean
}) {
  const [picked, setPicked] = useState<{ platform: string | null; event: string | null }>({ platform: null, event: null })
  const urls = useSignedUrls(
    works.map((w) => w.cover).filter((c): c is string => Boolean(c)),
    PHOTO_BUCKET,
    true,
  )
  const events = useMemo(() => [...new Set(works.flatMap((w) => w.event ?? []))], [works])
  const platforms = useMemo(() => [...new Set(works.flatMap(workPlatforms))], [works])
  // 選到的項目可能因為資料更新而消失
  const event = picked.event && events.includes(picked.event) ? picked.event : null
  const platform = picked.platform && platforms.includes(picked.platform) ? picked.platform : null
  const shown = works.filter((w) => (!event || w.event === event) && (!platform || workPlatforms(w).includes(platform)))

  return (
    <>
      {filter && (
        <>
          <Chips label="平台" options={platforms} value={platform} onChange={(v) => setPicked((p) => ({ ...p, platform: v }))} />
          <Chips label="Game Jam" options={events} value={event} onChange={(v) => setPicked((p) => ({ ...p, event: v }))} />
        </>
      )}
      {shown.length === 0 && <p className="muted">沒有同時符合這兩個條件的作品。</p>}
      <div className="site-grid">
        {shown.map((w) => (
          <Link key={w.id} to={linkTo(w)} className="site-card work-card">
            <div className="site-cover">
              {w.cover && urls[w.cover] ? <img src={urls[w.cover]} alt="" loading="lazy" /> : <Gamepad2 size={44} />}
              {badge?.(w)}
            </div>
            <div className="site-card-body">
              {w.event && <small className="muted">{w.event}</small>}
              <strong>{w.title}</strong>
              {w.tagline && <p>{w.tagline}</p>}
              <small className="muted work-by">{w.credits || w.author || '夜城成員'}</small>
              {workPlatforms(w).length > 0 && (
                <div className="work-platforms">
                  {workPlatforms(w).map((p) => (
                    <span key={p} className="tag">
                      {p}
                    </span>
                  ))}
                </div>
              )}
              <span className="site-card-cta">
                看作品 <ArrowRight size={14} />
              </span>
            </div>
          </Link>
        ))}
      </div>
    </>
  )
}
