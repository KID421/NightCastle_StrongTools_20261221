import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Gamepad2, Send } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { usePublicWorks, type WorkDetail } from '../../lib/works'
import MemberLink from '../../components/MemberLink'
import WorkBody from '../../components/WorkBody'
import WorksGrid from '../../components/WorksGrid'
import { NotFound, SiteShell, useSiteData } from './Site'

/** 官網作品牆 */
export default function SiteWorksPage() {
  const site = useSiteData()
  const { works, missing } = usePublicWorks()
  useEffect(() => {
    document.title = '成員作品｜夜城'
  }, [])
  return (
    <SiteShell title={site.data?.title} links={site.data?.links}>
      <Link to="/site" className="site-back">
        <ArrowLeft size={15} /> 回首頁
      </Link>
      <section className="site-section first">
        <div className="site-works-head">
          <div>
            <h2>
              <Gamepad2 size={20} /> 成員作品
            </h2>
            <p className="muted">夜城成員自己做的遊戲與作品。</p>
          </div>
          <MemberLink to="/works?new=1" className="site-btn">
            <Send size={16} /> 投稿作品
          </MemberLink>
        </div>
        {missing ? (
          <p className="muted">作品牆暫時讀不到資料，請稍後再試。</p>
        ) : !works ? (
          <div className="skeleton" style={{ height: 260 }} />
        ) : works.length === 0 ? (
          <p className="muted">還沒有作品上架，歡迎登入後投稿第一件。</p>
        ) : (
          <WorksGrid works={works} filter linkTo={(w) => `/site/works/${w.id}`} />
        )}
      </section>
    </SiteShell>
  )
}

/** 官網單件作品 */
export function SiteWorkPage() {
  const { id = '' } = useParams()
  const site = useSiteData()
  const [work, setWork] = useState<WorkDetail | null>(null)
  const [missing, setMissing] = useState(false)
  useEffect(() => {
    setWork(null)
    setMissing(false)
    supabase.rpc('public_work', { p_id: id }).then(({ data, error }) => {
      if (error || !data) return setMissing(true)
      setWork(data as WorkDetail)
      document.title = `${(data as WorkDetail).title}｜夜城`
    })
  }, [id])

  if (missing) return <NotFound links={site.data?.links} title={site.data?.title} />
  if (!work) return <SiteShell title={site.data?.title}>{null}</SiteShell>
  return (
    <SiteShell title={site.data?.title} links={site.data?.links}>
      <Link to="/site/works" className="site-back">
        <ArrowLeft size={15} /> 全部作品
      </Link>
      <article className="site-article site-work">
        <h1>{work.title}</h1>
        {work.event && (
          <small className="muted work-event">
            <Gamepad2 size={14} />{' '}
            {work.event_id ? (
              <Link to={`/site/event/${work.event_id}`} className="link">
                {work.event}
              </Link>
            ) : (
              work.event
            )}
          </small>
        )}
        <WorkBody work={work} />
      </article>
    </SiteShell>
  )
}
