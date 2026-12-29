import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigationType } from 'react-router-dom'
import {
  CalendarDays,
  ChevronDown,
  ClipboardList,
  Gamepad2,
  History,
  Info,
  Joystick,
  LogIn,
  LogOut,
  Megaphone,
  Menu,
  MessageCircle,
  MonitorPlay,
  Newspaper,
  Ticket,
  Vote,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import Avatar from './Avatar'
import MemberLink from './MemberLink'
import { useSiteAccess } from '../lib/siteAccess'

interface NavItem {
  label: string
  icon: LucideIcon
  /** 首頁區塊的 id；頁面上沒有這個區塊時不顯示連結 */
  section?: string
  /** 其他頁面的路徑 */
  to?: string
  /** 需要登入的頁面 */
  member?: boolean
}

const primary: NavItem[] = [
  { label: '活動', icon: CalendarDays, section: 'upcoming' },
  { label: '投票', icon: Vote, section: 'polls' },
  { label: '作品', icon: Joystick, to: '/site/works' },
  { label: '夜城街道', icon: Gamepad2, to: '/street', member: true },
]
const more: NavItem[] = [
  { label: '關於我們', icon: Info, section: 'about' },
  { label: '問卷調查', icon: ClipboardList, section: 'surveys' },
  { label: 'YouTube 影片', icon: MonitorPlay, section: 'videos' },
  { label: '最新文章', icon: Newspaper, section: 'posts' },
  { label: '活動回顧', icon: History, section: 'past' },
  { label: '版本更新', icon: Megaphone, to: '/site/updates' },
]
const mine: NavItem = { label: '我的報名', icon: Ticket, to: '/my' }

const sectionIds = [...primary, ...more].flatMap((i) => i.section ?? [])
const CACHE = 'nc_site_sections'
const readCache = (): string[] => {
  try {
    return JSON.parse(sessionStorage.getItem(CACHE) ?? '') as string[]
  } catch {
    return ['upcoming']
  }
}

/** 首頁目前有哪些區塊、捲到哪一個。直接看頁面內容，所以區塊換順序或隱藏時不用改這裡 */
function useSections(isHome: boolean) {
  const [found, setFound] = useState<string[]>(readCache)
  const [current, setCurrent] = useState<string | null>(null)
  useEffect(() => {
    if (!isHome) return
    let frame = 0
    const update = () => {
      frame = 0
      // 資料還沒載入時先沿用上次的結果，避免連結閃一下
      if (!document.querySelector('.site-main section')) return
      const els = sectionIds.flatMap((id) => document.getElementById(id) ?? [])
      const ids = els.map((el) => el.id)
      sessionStorage.setItem(CACHE, JSON.stringify(ids))
      setFound((old) => (old.join() === ids.join() ? old : ids))
      const line = window.innerHeight * 0.35
      const inView = els.find((el) => {
        const r = el.getBoundingClientRect()
        return r.top <= line && r.bottom > line
      })
      setCurrent(inView?.id ?? null)
    }
    const queue = () => {
      frame ||= requestAnimationFrame(update)
    }
    queue()
    const watch = new MutationObserver(queue)
    const main = document.querySelector('.site-main')
    if (main) watch.observe(main, { childList: true, subtree: true })
    window.addEventListener('scroll', queue, { passive: true })
    window.addEventListener('resize', queue)
    return () => {
      cancelAnimationFrame(frame)
      watch.disconnect()
      window.removeEventListener('scroll', queue)
      window.removeEventListener('resize', queue)
    }
  }, [isHome])
  return { found, current: isHome ? current : null }
}

/** 捲到區塊。上方的圖片和資料晚到會把區塊往下推，所以先跟著校正一下，使用者自己捲動就停 */
function followSection(id: string) {
  const until = Date.now() + 2500
  const stop = () => {
    clearInterval(timer)
    for (const ev of ['wheel', 'touchstart', 'keydown', 'pointerdown']) window.removeEventListener(ev, stop)
  }
  const go = () => {
    if (Date.now() > until) return stop()
    document.getElementById(id)?.scrollIntoView()
  }
  const timer = setInterval(go, 150)
  for (const ev of ['wheel', 'touchstart', 'keydown', 'pointerdown'])
    window.addEventListener(ev, stop, { passive: true })
  go()
  return stop
}

/** 官網導覽列：捲動時固定在最上面，手機收成選單 */
export default function SiteNav({ title, discord }: { title?: string; discord?: string }) {
  const { session, profile, guestLimited, signOut } = useAuth()
  const location = useLocation()
  const navType = useNavigationType()
  const isHome = location.pathname === '/' || location.pathname === '/site'
  const { found, current } = useSections(isHome)
  const [open, setOpen] = useState<'menu' | 'more' | null>(null)
  const [scrolled, setScrolled] = useState(false)
  const nav = useRef<HTMLElement>(null)
  const close = useCallback(() => setOpen(null), [])

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // 從其他頁點區塊連結回首頁：捲到那一區；換到新頁面：回到最上面（上一頁不動）
  const target = (location.state as { section?: string } | null)?.section
  useEffect(() => {
    if (navType === 'POP') return
    if (isHome && target) return followSection(target)
    window.scrollTo(0, 0)
  }, [isHome, target, navType, location.key])

  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => {
      if (!nav.current?.contains(e.target as Node)) close()
    }
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      close()
      nav.current?.querySelector<HTMLElement>('[aria-expanded="true"]')?.focus()
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', esc)
    }
  }, [open, close])

  // 官網沒開放時（例如從登入頁來看隱私權政策），不列出通往官網的連結
  const siteOpen = useSiteAccess()
  const visible = (i: NavItem) => siteOpen === true && (!i.section || found.includes(i.section))
  const isActive = (i: NavItem) =>
    i.section ? current === i.section : !!i.to && (location.pathname === i.to || location.pathname.startsWith(`${i.to}/`))

  const item = (i: NavItem) => {
    const { icon: Icon, label } = i
    const className = `site-nav-link ${isActive(i) ? 'on' : ''}`
    const body = (
      <>
        <Icon size={16} /> {label}
      </>
    )
    if (i.member)
      return (
        <MemberLink key={label} to={i.to!} className={className}>
          {body}
        </MemberLink>
      )
    return (
      <Link
        key={label}
        to={i.to ?? '/site'}
        state={i.section ? { section: i.section } : undefined}
        className={className}
        aria-current={isActive(i) ? (i.section ? 'location' : 'page') : undefined}
        onClick={close}
      >
        {body}
      </Link>
    )
  }

  const moreItems = more.filter(visible)
  const discordLink = discord && (
    <a className="site-nav-discord" href={discord} target="_blank" rel="noreferrer noopener" onClick={close}>
      <MessageCircle size={16} /> 加入 Discord
    </a>
  )

  return (
    <header ref={nav} className={`site-nav ${scrolled || open === 'menu' ? 'solid' : ''}`}>
      <div className="site-nav-bar">
        <Link to="/site" className="site-brand" onClick={close}>
          <img src="./icons/logo-64.png" alt="" />
          <span>{title ?? '夜城'}</span>
        </Link>
        <nav className="site-nav-links" aria-label="主要導覽">
          {primary.filter(visible).map(item)}
          <div className="site-nav-more" hidden={!siteOpen}>
            <button
              type="button"
              className={`site-nav-link ${moreItems.some(isActive) ? 'on' : ''}`}
              aria-expanded={open === 'more'}
              aria-controls="site-nav-more"
              onClick={() => setOpen(open === 'more' ? null : 'more')}
            >
              更多 <ChevronDown size={15} />
            </button>
            {open === 'more' && (
              <div id="site-nav-more" className="site-nav-pop">
                {moreItems.map(item)}
              </div>
            )}
          </div>
        </nav>
        <span className="site-nav-gap" />
        <div className="site-nav-side">
          {item(mine)}
          {discordLink}
        </div>
        {guestLimited ? (
          // 只開放報名的一般成員沒有工作區可以回，這裡改放登出
          <button type="button" className="site-login" title={`登出 ${profile?.display_name ?? ''}`} onClick={signOut}>
            <Avatar profile={profile} size={20} /> 登出 <LogOut size={15} />
          </button>
        ) : (
          <Link to={session ? '/' : '/login'} className="site-login" onClick={close}>
            {session ? <Avatar profile={profile} size={20} /> : <LogIn size={15} />}
            {session ? '回到工作區' : '登入'}
          </Link>
        )}
        <button
          type="button"
          className="site-nav-toggle"
          aria-label={open === 'menu' ? '關閉選單' : '開啟選單'}
          aria-expanded={open === 'menu'}
          aria-controls="site-nav-menu"
          onClick={() => setOpen(open === 'menu' ? null : 'menu')}
        >
          {open === 'menu' ? <X size={22} /> : <Menu size={22} />}
        </button>
      </div>
      {open === 'menu' && (
        <nav id="site-nav-menu" className="site-nav-menu" aria-label="手機選單">
          {[...primary.filter(visible), ...moreItems, mine].map(item)}
          {discordLink}
        </nav>
      )}
    </header>
  )
}
