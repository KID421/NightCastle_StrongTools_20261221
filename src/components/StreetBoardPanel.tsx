import { Link } from 'react-router-dom'
import { Lock } from 'lucide-react'
import Drawer from './Drawer'
import { shortDate } from '../lib/date'
import { excerpt } from '../lib/richtext'
import type { Notice } from '../lib/streetNotices'
import type { StreetSpot } from '../lib/streetSpots'
import { plainText } from '../lib/markdown'

/** 霓虹街區的公告板：列出最新消息，點一下看全文 */
export function StreetNoticePanel({ title, notices, onClose }: { title: string; notices: Notice[]; onClose: () => void }) {
  return (
    <Drawer title={title} onClose={onClose}>
      <section className="spot-feed">
        {notices.map((n) => (
          <Link key={n.id} className="spot-item" to={`/news?post=${n.id}`}>
            <span>
              <strong>{n.title}</strong>
              <small>{shortDate(n.happened_on)}</small>
              <em>{excerpt(n.body, 90)}</em>
            </span>
          </Link>
        ))}
        {!notices.length && <p className="muted small-text">目前沒有公告。</p>}
        <p className="spot-more">
          <Link to="/news">到最新消息看全部</Link>
        </p>
      </section>
    </Drawer>
  )
}

/** 河岸聊天區：把原版街道的頻道佈告欄收成一張清單 */
export function StreetChannelPanel({ spots, onOpen, onClose }: { spots: StreetSpot[]; onOpen: (id: string) => void; onClose: () => void }) {
  const groups = [...new Set(spots.map((s) => s.zone_name))]
  return (
    <Drawer title="💬 河岸聊天區" onClose={onClose}>
      <p className="muted small-text">夜城 Discord 的頻道都在這裡，點一個看介紹再前往。想直接跟街上的人說話，關掉這裡再打開聊天就可以。</p>
      {groups.map((g) => (
        <section key={g} className="spot-feed">
          <h3>{g}</h3>
          {spots
            .filter((s) => s.zone_name === g)
            .map((s) => (
              <button key={s.id} className="spot-item lift-item" onClick={() => onOpen(s.id)}>
                <span className="spot-emoji">{s.emoji}</span>
                <span>
                  <strong>{s.name}</strong>
                  {s.intro && <em>{plainText(s.intro)}</em>}
                </span>
                {s.locked && <Lock size={14} aria-label="有權限限制" />}
              </button>
            ))}
        </section>
      ))}
      {!spots.length && <p className="muted">還沒有頻道。</p>}
    </Drawer>
  )
}
