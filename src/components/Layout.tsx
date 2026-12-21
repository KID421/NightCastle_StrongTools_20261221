import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import {
  Bell,
  CalendarDays,
  CheckSquare,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Menu,
  Users,
  Wallet,
  Moon,
} from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import Avatar from './Avatar'

const links = [
  { to: '/', label: '總覽', icon: LayoutDashboard, end: true },
  { to: '/projects', label: '活動專案', icon: FolderKanban },
  { to: '/todos', label: '待辦', icon: CheckSquare },
  { to: '/calendar', label: '行事曆', icon: CalendarDays },
  { to: '/ledger', label: '記帳', icon: Wallet },
]

export default function Layout() {
  const { profile, signOut } = useAuth()
  const [open, setOpen] = useState(false)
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
        <span className="brand-text">夜城工具人</span>
      </header>
      {open && <div className="sidebar-backdrop" onClick={() => setOpen(false)} />}
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <div className="brand">
          <span className="brand-mark">
            <Moon size={16} />
          </span>
          <span className="brand-text">夜城工具人</span>
        </div>
        <nav>
          <div className="nav-label">工作區</div>
          {nav.map(({ to, label, icon: Icon, ...rest }) => (
            <NavLink key={to} to={to} end={'end' in rest ? rest.end : undefined}>
              <Icon size={17} />
              {label}
            </NavLink>
          ))}
        </nav>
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
    </div>
  )
}
