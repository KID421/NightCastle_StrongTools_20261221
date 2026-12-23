import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import {
  Bell,
  CalendarDays,
  ChartColumn,
  CheckSquare,
  ExternalLink,
  FolderKanban,
  FolderOpen,
  Gamepad2,
  Joystick,
  LayoutDashboard,
  LogOut,
  Coins,
  Megaphone,
  Share,
  Smartphone,
  Ticket,
  Menu,
  Package,
  Search,
  Globe,
  Users,
  Wallet,
  Vote,
  ClipboardList,
  History,
} from 'lucide-react'
import NotificationBell, { useNotifications } from './NotificationBell'
import CommandPalette from './CommandPalette'
import { useAuth } from '../auth/AuthProvider'
import Avatar from './Avatar'
import { useInstall } from '../lib/pwa'
import { useOnline } from '../lib/online'
import { APP_VERSION, useNewVersion } from '../lib/version'
import { useMediaFolder } from '../lib/mediaFolder'
import { coinText, useCoinBalance } from '../lib/coins'
import { roleLabel } from '../lib/members'

const links = [
  { to: '/', label: '總覽', icon: LayoutDashboard, end: true },
  { to: '/news', label: '最新消息', icon: Megaphone },
  { to: '/polls', label: '投票', icon: Vote },
  { to: '/surveys', label: '問卷', icon: ClipboardList },
  { to: '/works', label: '作品牆', icon: Joystick },
  { to: '/projects', label: '活動專案', icon: FolderKanban },
  { to: '/todos', label: '待辦', icon: CheckSquare },
  { to: '/calendar', label: '行事曆', icon: CalendarDays },
  { to: '/ledger', label: '記帳', icon: Wallet },
  { to: '/equipment', label: '器材借用', icon: Package },
  { to: '/street', label: '夜城街道', icon: Gamepad2 },
  { to: '/coins', label: '夜幣', icon: Coins },
  { to: '/activity', label: '編輯紀錄', icon: History },
]

export default function Layout() {
  const { profile, signOut } = useAuth()
  const [open, setOpen] = useState(false)
  const [iosHelp, setIosHelp] = useState(false)
  const pwa = useInstall()
  const newVersion = useNewVersion()
  const location = useLocation()

  useEffect(() => setOpen(false), [location.pathname])
  const notifs = useNotifications(profile?.id)
  const online = useOnline(profile?.id)
  const coins = useCoinBalance(profile?.id).balance

  // 全站搜尋：Ctrl+K / ⌘K，或其他地方（例如點標籤）呼叫 openSearch()
  const [search, setSearch] = useState<{ open: boolean; q: string }>({ open: false, q: '' })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setSearch((s) => ({ open: !s.open, q: '' }))
      }
    }
    const onOpen = (e: Event) => setSearch({ open: true, q: (e as CustomEvent<string>).detail ?? '' })
    window.addEventListener('keydown', onKey)
    window.addEventListener('nc:search', onOpen)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('nc:search', onOpen)
    }
  }, [])
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform)

  const guest = profile?.role === 'guest'
  const admin = profile?.role === 'admin'
  const mediaFolder = useMediaFolder(admin)
  const nav = [
    ...(guest ? links.filter((l) => ['/news', '/polls', '/surveys', '/works', '/street', '/coins'].includes(l.to)) : links),
    ...(admin
      ? [
          { to: '/insights', label: '數據洞察', icon: ChartColumn },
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
        <span style={{ flex: 1 }} />
        <button className="icon-btn" aria-label="搜尋" onClick={() => setSearch({ open: true, q: '' })}>
          <Search size={18} />
        </button>
        <NotificationBell state={notifs} />
      </header>
      {open && <div className="sidebar-backdrop" onClick={() => setOpen(false)} />}
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <div className="brand-row">
          <Link to="/" className="brand" aria-label="回到總覽">
            <img className="brand-mark" src="./icons/logo-64.png" alt="" />
            <span className="brand-text">夜城工具人</span>
          </Link>
          <span className="sidebar-bell">
            <NotificationBell state={notifs} />
          </span>
        </div>
        <button className="search-btn" onClick={() => setSearch({ open: true, q: '' })}>
          <Search size={15} /> 搜尋
          <kbd>{isMac ? '⌘' : 'Ctrl'} K</kbd>
        </button>
        <nav>
          <div className="nav-label">工作區</div>
          {nav.map(({ to, label, icon: Icon, ...rest }) => (
            <NavLink key={to} to={to} end={'end' in rest ? rest.end : undefined}>
              <Icon size={17} />
              {label}
              {to === '/street' && online.length > 0 && (
                <span className="nav-count" title={`${online.length} 人在線`}>
                  {online.length}
                </span>
              )}
            </NavLink>
          ))}
          {admin &&
            (mediaFolder ? (
              <a href={mediaFolder} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)}>
                <FolderOpen size={17} />
                活動雲端
                <ExternalLink size={13} className="nav-ext" aria-label="另開分頁" />
              </a>
            ) : (
              <Link to="/settings" state={{ focus: 'media-folder' }} onClick={() => setOpen(false)}>
                <FolderOpen size={17} />
                活動雲端
                <span className="nav-hint">待設定</span>
              </Link>
            ))}
          <div className="nav-label">對外</div>
          <Link to="/my">
            <Ticket size={17} />
            我的報名
          </Link>
          <Link to="/site">
            <Globe size={17} />
            公開官網
          </Link>
        </nav>
        {(pwa.canPrompt || pwa.iosHint) && (
          <button className="install-btn" onClick={() => (pwa.canPrompt ? void pwa.install() : setIosHelp(true))}>
            <Smartphone size={16} /> 安裝到手機主畫面
          </button>
        )}
        <div className="me">
          <NavLink to="/me" className="me-link" title="我的個人頁面">
            <Avatar profile={profile} size={32} />
            <div className="me-text">
              <div className="me-name">{profile?.display_name ?? '未命名'}</div>
              <small>
                {profile && roleLabel[profile.role]}
                {coins !== null && (
                  <span className="me-coin" title="夜幣">
                    <Coins size={12} aria-label="夜幣" /> {coinText(coins)}
                  </span>
                )}
              </small>
            </div>
          </NavLink>
          <button className="icon-btn" title="登出" aria-label="登出" onClick={signOut}>
            <LogOut size={16} />
          </button>
        </div>
        <Link to="/changelog" className="version-link">
          v{APP_VERSION} · 開發日誌
          {newVersion && <span className="version-dot" title="有新的更新內容" />}
        </Link>
      </aside>
      <main className="content">
        <Outlet context={online} />
      </main>
      <CommandPalette open={search.open} initial={search.q} onClose={() => setSearch({ open: false, q: '' })} />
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
