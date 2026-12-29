import { lazy, Suspense, useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import {
  LogOut,
  Coins,
  Smartphone,
  Ticket,
  Menu,
  Search,
  Globe,
  PanelsTopLeft,
  PawPrint,
} from 'lucide-react'
import NotificationBell, { useNotifications } from './NotificationBell'
import CommandPalette from './CommandPalette'
import InstallHelp from './InstallHelp'
import UpdateBanner from './UpdateBanner'
import { useAuth } from '../auth/AuthProvider'
import { useSiteAccess } from '../lib/siteAccess'
import Avatar from './Avatar'
import { useInstall } from '../lib/pwa'
import { useOnline } from '../lib/online'
import { APP_VERSION, useNewVersion } from '../lib/version'
import { coinText, useCoinBalance } from '../lib/coins'
import { roleLabel } from '../lib/members'
import { featuresFor } from '../lib/nav'
import { setPetPrefs, usePetPrefs } from '../lib/pet'

const Pet = lazy(() => import('./pet/Pet'))
/** 這一頁已經有同一個 AI 對話，寵物先讓開 */
const PET_AWAY = ['/ai']

export default function Layout() {
  const { profile, signOut } = useAuth()
  const siteOpen = useSiteAccess()
  const [open, setOpen] = useState(false)
  const [installHelp, setInstallHelp] = useState(false)
  const pwa = useInstall()
  const newVersion = useNewVersion()
  const pet = usePetPrefs()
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

  const nav = featuresFor(profile?.role).filter((f) => !f.hidden)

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
          {nav.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end}>
              <Icon size={17} />
              {label}
              {to === '/street' && online.length > 0 && (
                <span className="nav-count" title={`${online.length} 人在線`}>
                  {online.length}
                </span>
              )}
            </NavLink>
          ))}
          <div className="nav-label">對外</div>
          <Link to="/my">
            <Ticket size={17} />
            我的報名
          </Link>
          {siteOpen && (
            <Link to="/site">
              <Globe size={17} />
              公開官網
            </Link>
          )}
          {profile?.role === 'admin' && (
            <Link to="/site-editor">
              <PanelsTopLeft size={17} />
              編輯官網
            </Link>
          )}
        </nav>
        {pwa.available && (
          <button
            className="install-btn"
            onClick={() => {
              if (pwa.canPrompt) return void pwa.install()
              // 選單會蓋住說明視窗，先收起來
              setOpen(false)
              setInstallHelp(true)
            }}
          >
            <Smartphone size={16} /> 安裝到手機主畫面
          </button>
        )}
        <button
          className="search-btn pet-toggle"
          aria-pressed={!pet.hidden}
          onClick={() => {
            setPetPrefs({ hidden: !pet.hidden })
            setOpen(false)
          }}
        >
          <PawPrint size={15} /> {pet.hidden ? `叫${pet.name}出來` : `讓${pet.name}回家`}
        </button>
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
      {installHelp && <InstallHelp guide={pwa.guide} onClose={() => setInstallHelp(false)} />}
      {!pet.hidden && !PET_AWAY.includes(location.pathname) && (
        <Suspense fallback={null}>
          <Pet />
        </Suspense>
      )}
      <UpdateBanner />
    </div>
  )
}
