import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Joystick, Send } from 'lucide-react'
import { usePublicWorks } from '../lib/works'
import MemberLink from './MemberLink'
import WorksGrid from './WorksGrid'

/** 官網首頁的「成員作品」：預設最新 6 件；還沒有作品時邀請投稿 */
export default function SiteWorks({ title = '成員作品', limit = 6 }: { title?: ReactNode; limit?: number }) {
  const { works } = usePublicWorks(limit)
  if (!works) return null
  if (works.length === 0) {
    return (
      <section className="site-section" id="works">
        <div className="site-game">
          <Joystick size={40} />
          <div>
            <h2>{title}</h2>
            <p>做過遊戲嗎？itch.io、Steam、手機遊戲都可以放上來，讓更多人玩到。</p>
          </div>
          <MemberLink to="/works?new=1" className="site-btn">
            <Send size={16} /> 投稿作品
          </MemberLink>
        </div>
      </section>
    )
  }
  return (
    <section className="site-section" id="works">
      <div className="site-works-head">
        <h2>
          <Joystick size={20} /> {title}
        </h2>
        <MemberLink to="/works?new=1" className="site-btn small">
          <Send size={14} /> 投稿作品
        </MemberLink>
      </div>
      <WorksGrid works={works} linkTo={(w) => `/site/works/${w.id}`} />
      <Link to="/site/works" className="site-card-cta">
        看全部作品 <ArrowRight size={14} />
      </Link>
    </section>
  )
}
