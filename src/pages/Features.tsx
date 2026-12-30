import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { BookOpen, ChartColumn, Gift, Armchair, MailPlus, Presentation, Swords, Ticket, UtensilsCrossed, type LucideIcon } from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import { useSiteAccess } from '../lib/siteAccess'
import FeatureThumb from '../components/FeatureThumb'
import { isStaff, type Project } from '../lib/supabase'
import { featuresFor, FEATURES_PATH, type FeatureGroup } from '../lib/nav'
import { useProjects } from '../lib/projects'
import { projectLeads } from '../lib/todo'
import { ymd } from '../lib/date'
import './features.css'

const groups: { id: FeatureGroup; label: string }[] = [
  { id: 'work', label: '籌備活動' },
  { id: 'community', label: '社群' },
  { id: 'admin', label: '管理' },
  { id: 'public', label: '對外' },
]

function Card({ to, thumb, label, about, icon: Icon }: { to: string; thumb: string; label: string; about: string; icon: LucideIcon }) {
  return (
    <Link to={to} className="feature-card">
      <FeatureThumb id={thumb} icon={Icon} />
      <span className="feature-text">
        <Icon size={17} aria-hidden />
        <strong>{label}</strong>
        <small>{about}</small>
      </span>
    </Link>
  )
}

/** 所有功能：用縮圖列出這個身份能用的頁面 */
export default function Features() {
  const { profile } = useAuth()
  const siteOpen = useSiteAccess()
  const list = featuresFor(profile?.role).filter((f) => f.to !== FEATURES_PATH && (f.to !== '/site' || siteOpen))

  return (
    <section className="page">
      <div className="page-head">
        <div>
          <h1>所有功能</h1>
          <p className="muted sub">點縮圖就會切換到那一頁</p>
        </div>
      </div>
      {groups.map((g) => {
        const items = list.filter((f) => f.group === g.id)
        if (!items.length) return null
        return (
          <div key={g.id} className="feature-group">
            <h2>{g.label}</h2>
            <div className="feature-grid">
              {items.map((f) => (
                <Card key={f.to} to={f.to} thumb={f.to} label={f.label} about={f.about} icon={f.icon} />
              ))}
            </div>
            {g.id === 'work' && isStaff(profile?.role) && <EventTools isAdmin={profile?.role === 'admin'} meId={profile?.id} />}
          </div>
        )
      })}
    </section>
  )
}

/** 預設選正在進行或最快要舉辦的活動，都沒有就選最近一場 */
function nearest(projects: Project[]) {
  const today = ymd(new Date())
  const upcoming = projects
    .filter((p) => (p.status === 'planning' || p.status === 'active') && p.starts_on && (p.ends_on ?? p.starts_on) >= today)
    .sort((a, b) => a.starts_on!.localeCompare(b.starts_on!))
  return upcoming[0] ?? projects.find((p) => p.status !== 'archived') ?? projects[0]
}

const tools: { tab: string; label: string; about: string; icon: LucideIcon }[] = [
  { tab: 'reg', label: '報名報到', about: '票種、付款和現場掃碼', icon: Ticket },
  { tab: 'invite', label: '邀請名單', about: '誰要邀請、發了沒、報名了沒', icon: MailPlus },
  { tab: 'seats', label: '座位安排', about: '排桌椅、座位和桌長', icon: Armchair },
  { tab: 'meals', label: '點餐', about: '菜單、每人點餐和餐費', icon: UtensilsCrossed },
  { tab: 'posts', label: '活動日誌', about: '記錄籌備過程和照片', icon: BookOpen },
  { tab: 'boards', label: '活動白板', about: '這場活動的討論和規劃', icon: Presentation },
  { tab: 'draw', label: '抽獎', about: '設定獎項，投影大螢幕', icon: Gift },
  { tab: 'jam', label: 'Game Jam', about: '主題投票、隊伍和評分', icon: Swords },
  { tab: 'report', label: '結算報告', about: '人數、收支和問卷結果', icon: ChartColumn },
]

/** 活動專案內頁的工具，要先選是哪一場活動 */
function EventTools({ isAdmin, meId }: { isAdmin: boolean; meId?: string }) {
  const { projects, loaded } = useProjects()
  const [picked, setPicked] = useState('')
  const project = useMemo(() => projects.find((p) => p.id === picked) ?? nearest(projects), [projects, picked])

  if (!loaded) return <div className="skeleton feature-tools-loading" />
  if (!project) return null

  // 結算報告只有管理員和活動負責人能看，和活動專案內頁一致
  const canReport = isAdmin || (!!meId && projectLeads(project).includes(meId))
  return (
    <div className="feature-tools">
      <label className="feature-tools-head">
        <h3>活動裡的工具</h3>
        <select value={project.id} onChange={(e) => setPicked(e.target.value)} aria-label="選擇活動">
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <div className="feature-grid small">
        {tools
          .filter((t) => t.tab !== 'report' || canReport)
          .map((t) => (
            <Card key={t.tab} to={`/projects/${project.id}?tab=${t.tab}`} thumb={t.tab} label={t.label} about={t.about} icon={t.icon} />
          ))}
      </div>
    </div>
  )
}
