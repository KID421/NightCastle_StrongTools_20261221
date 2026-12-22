import { useEffect, useState } from 'react'
import { badgeInfo, syncBadges, type BadgeState } from '../lib/badges'

/** 個人頁面的成就徽章；尚未執行 0040 時不顯示 */
export default function BadgeWall() {
  const [list, setList] = useState<BadgeState[] | null>(null)

  useEffect(() => {
    let alive = true
    void syncBadges().then((r) => alive && setList(r))
    return () => {
      alive = false
    }
  }, [])

  if (!list) return null
  const earned = list.filter((b) => b.earned_at)

  return (
    <div className="panel badge-panel">
      <div className="panel-head">
        <h3>成就徽章</h3>
        <span className="muted small-text">
          {earned.length} / {list.length}
        </span>
      </div>
      <ul className="badge-wall">
        {[...earned, ...list.filter((b) => !b.earned_at)].map((b) => {
          const { icon, name, how } = badgeInfo[b.badge]
          return (
            <li key={b.badge} className={b.earned_at ? 'earned' : undefined}>
              <span className="badge-icon" aria-hidden>
                {icon}
              </span>
              <div>
                <strong>{name}</strong>
                <small>{how}</small>
                {b.earned_at ? (
                  <small className="badge-date">{new Date(b.earned_at).toLocaleDateString('zh-TW')} 獲得</small>
                ) : (
                  <small>
                    <progress value={b.progress} max={b.goal} aria-label={`${name}的進度`} />{' '}
                    {b.progress.toLocaleString('zh-TW')} / {b.goal.toLocaleString('zh-TW')}
                  </small>
                )}
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
