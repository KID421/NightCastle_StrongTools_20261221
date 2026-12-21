import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'

const links = [
  { to: '/', label: '總覽', end: true },
  { to: '/todos', label: '待辦' },
  { to: '/calendar', label: '行事曆' },
  { to: '/ledger', label: '記帳' },
]

export default function Layout() {
  const { profile, signOut } = useAuth()
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">夜城工具人</div>
        <nav>
          {links.map((l) => (
            <NavLink key={l.to} to={l.to} end={l.end}>
              {l.label}
            </NavLink>
          ))}
          {profile?.role === 'admin' && <NavLink to="/members">成員管理</NavLink>}
        </nav>
        <div className="me">
          {profile?.avatar_url && <img src={profile.avatar_url} alt="" />}
          <div>
            <div>{profile?.display_name ?? '未命名'}</div>
            <small>{profile?.role === 'admin' ? '管理員' : '夥伴'}</small>
          </div>
          <button className="ghost" onClick={signOut}>登出</button>
        </div>
      </aside>
      <main className="content">
        <Outlet />
      </main>
    </div>
  )
}
