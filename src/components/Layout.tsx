import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import {
  Bell,
  CalendarDays,
  CheckSquare,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Share,
  Smartphone,
  Menu,
  Users,
  Wallet,
} from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import Avatar from './Avatar'
import { useInstall } from '../lib/pwa'

const links = [
  { to: '/', label: '總覽', icon: LayoutDashboard, end: true },
  { to: '/news', label: '最新消息', icon: Megaphone },
  { to: '/projects', label: '活動專案', icon: FolderKanban },
  { to: '/todos', label: '待辦', icon: CheckSquare },
  { to: '/calendar', label: '行事曆', icon: CalendarDays },
  { to: '/ledger', label: '記帳', icon: Wallet },
]

export default function Layout() {
  const { profile, signOut } = useAuth()
  const [open, setOpen] = useState(false)
  const [iosHelp, setIosHelp] = useState(false)
  const pwa = useInstall()
  const location = useLocation()

  useEffect(() => setOpen(false), [location.pathname])

  const nav = [
    ...links,
    ...(profile?.role === 'admin'
      ? [
          { to: '/members', label: '成員管理', icon: Users },
          { to: '/settings', label: '通知設定', icon: Bell },
        ]
      : []),
  ]

  return (
    <div className="shell">
      <header className="topbar">
        <button className="icon-btn" aria-label="選單" onClick={() => setOpen(true)}>
          <Menu size={20} />
        </button>
        <Link to="/" className="brand-text topbar-brand" aria-label="回到總覽">
          夜城工具人
        </Link>
      </header>
      {open && <div className="sidebar-backdrop" onClick={() => setOpen(false)} />}
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <Link to="/" className="brand" aria-label="回到總覽">
          <img className="brand-mark" src="./icons/logo-64.png" alt="" />
          <span className="brand-text">夜城工具人</span>
        </Link>
        <nav>
          <div className="nav-label">工作區</div>
          {nav.map(({ to, label, icon: Icon, ...rest }) => (
            <NavLink key={to} to={to} end={'end' in rest ? rest.end : undefined}>
              <Icon size={17} />
              {label}
            </NavLink>
          ))}
        </nav>
        {(pwa.canPrompt || pwa.iosHint) && (
          <button className="install-btn" onClick={() => (pwa.canPrompt ? void pwa.install() : setIosHelp(true))}>
            <Smartphone size={16} /> 安裝到手機主畫面
          </button>
        )}
        <div className="me">
          <Avatar profile={profile} size={32} />
          <div className="me-text">
            <div className="me-name">{profile?.display_name ?? '未命名'}</div>
            <small>{profile?.role === 'admin' ? '管理員' : '夥伴'}</small>
          </div>
          <button className="icon-btn" title="登出" aria-label="登出" onClick={signOut}>
            <LogOut size={16} />
          </button>
        </div>
      </aside>
      <main className="content">
        <Outlet />
      </main>
      {iosHelp && (
        <div className="modal-backdrop" onClick={() => setIosHelp(false)}>
          <div className="modal ios-help" onClick={(e) => e.stopPropagation()}>
            <h3>加到 iPhone 主畫面</h3>
            <ol>
              <li>
                用 <strong>Safari</strong> 打開這個網站（LINE、Discord 內建瀏覽器不行）。
              </li>
              <li>
                點下方的「分享」按鈕 <Share size={15} />。
              </li>
              <li>往下滑，選「加入主畫面」，再按「新增」。</li>
            </ol>
            <p className="muted small-text">之後從主畫面的「夜城工具人」圖示打開，就會像 App 一樣全螢幕使用。</p>
            <div className="modal-actions">
              <button onClick={() => setIosHelp(false)}>知道了</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
