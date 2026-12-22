import { Link } from 'react-router-dom'
import { ArrowRight, Gamepad2 } from 'lucide-react'
import { usePublicWorks } from '../lib/works'
import WorksGrid from './WorksGrid'

/** 官網首頁的「成員作品」：最新 6 件；沒有上架的作品就不顯示 */
export default function SiteWorks() {
  const { works } = usePublicWorks(6)
  if (!works?.length) return null
  return (
    <section className="site-section" id="works">
      <h2>
        <Gamepad2 size={20} /> 成員作品
      </h2>
      <WorksGrid works={works} linkTo={(w) => `/site/works/${w.id}`} />
      <Link to="/site/works" className="site-card-cta">
        看全部作品 <ArrowRight size={14} />
      </Link>
    </section>
  )
}
