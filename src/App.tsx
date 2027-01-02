import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from './auth/AuthProvider'
import { isConfigured } from './lib/supabase'
import Layout from './components/Layout'
import Login from './pages/Login'
import Pending from './pages/Pending'
import Dashboard from './pages/Dashboard'
import Members from './pages/Members'
import Todos from './pages/Todos'
import Calendar from './pages/Calendar'
import Ledger from './pages/Ledger'
import Projects from './pages/Projects'
import ProjectDetail from './pages/ProjectDetail'
import Settings from './pages/Settings'
import { lazy, Suspense, useEffect } from 'react'
import { isSitePreview } from './lib/site'
import { useSiteAccess } from './lib/siteAccess'
import { trafficPath, useTraffic } from './lib/traffic'
import { usePetPrefs } from './lib/pet'

// 最新消息含編輯器，點進去才載入
const News = lazy(() => import('./pages/News'))
import PublicEvent from './pages/public/PublicEvent'
import PublicTicket from './pages/public/PublicTicket'

// 公開官網、倒數大螢幕：用到才載入
const SiteHome = lazy(() => import('./pages/public/Site'))
const SiteEventPage = lazy(() => import('./pages/public/Site').then((m) => ({ default: m.SiteEventPage })))
const SitePostPage = lazy(() => import('./pages/public/Site').then((m) => ({ default: m.SitePostPage })))
const SiteUpdatesPage = lazy(() => import('./pages/public/Site').then((m) => ({ default: m.SiteUpdatesPage })))
const MyRegistrations = lazy(() => import('./pages/public/MyRegistrations'))
const PrivacyPage = lazy(() => import('./pages/public/Privacy'))
const SiteWorksPage = lazy(() => import('./pages/public/Works'))
const SiteWorkPage = lazy(() => import('./pages/public/Works').then((m) => ({ default: m.SiteWorkPage })))
const SiteEditor = lazy(() => import('./pages/SiteEditor'))
const Pet = lazy(() => import('./components/pet/Pet'))
const JamScreen = lazy(() => import('./pages/JamScreen'))
const DrawScreen = lazy(() => import('./pages/DrawScreen'))
const Equipment = lazy(() => import('./pages/Equipment'))
const Surveys = lazy(() => import('./pages/Surveys'))
const SurveyEditor = lazy(() => import('./pages/survey/SurveyEditor'))
const SurveyResults = lazy(() => import('./pages/survey/SurveyResults'))
const SurveyForm = lazy(() => import('./pages/public/SurveyForm'))
const Polls = lazy(() => import('./pages/Polls'))
const Changelog = lazy(() => import('./pages/Changelog'))
const Activity = lazy(() => import('./pages/Activity'))
const Street = lazy(() => import('./pages/Street'))
const Assistant = lazy(() => import('./pages/Assistant'))
const Works = lazy(() => import('./pages/Works'))
const Coins = lazy(() => import('./pages/Coins'))
const Me = lazy(() => import('./pages/Me'))
const Card = lazy(() => import('./pages/Card'))
const Features = lazy(() => import('./pages/Features'))
const Resources = lazy(() => import('./pages/Resources'))
const Engagement = lazy(() => import('./pages/Engagement'))
const Desk = lazy(() => import('./pages/Desk'))
const Newcomers = lazy(() => import('./pages/Newcomers'))
const Insights = lazy(() => import('./pages/Insights'))

const Boards = lazy(() => import('./pages/Boards'))
const Board = lazy(() => {
  // 白板的字型和網站放在一起（vite.config.ts 會複製），不從外部網站載入；要在白板元件載入前設定
  ;(window as { EXCALIDRAW_ASSET_PATH?: string }).EXCALIDRAW_ASSET_PATH = new URL('./excalidraw/', document.baseURI).href
  return import('./pages/Board')
})

const lazyPage = (el: React.ReactNode) => (
  <Suspense fallback={<div className="skeleton" style={{ height: 260 }} />}>{el}</Suspense>
)

/** 夜城街道是整頁的遊戲，沒有左側選單 */
const streetPage = (
  <Suspense fallback={<div className="street-page loading">正在前往夜城街道…</div>}>
    <Street />
  </Suspense>
)

/** 官網上的桌面寵物；放在頁面外層，換頁時才不會重新出現。編輯器的預覽畫面不放 */
function SitePet() {
  const { hidden } = usePetPrefs()
  if (hidden || isSitePreview) return null
  return (
    <Suspense fallback={null}>
      <Pet />
    </Suspense>
  )
}

export default function App() {
  const { session, profile, guestLimited, loading, profileError, refreshProfile, signOut } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  // 官網可能還沒對外開放（0076）；隱私權政策一定要看得到
  const siteAccess = useSiteAccess()
  const onSite = /^\/site(\/|$)/.test(location.pathname) && location.pathname !== '/site/privacy'

  // 從需要登入的頁面（例如問卷）去登入，回來後帶回原頁
  useEffect(() => {
    if (!profile) return
    const back = localStorage.getItem('nc_after_login')
    // 還沒開通的人也能報名和看自己的報名，其他頁面等開通後再帶過去
    if (back && (profile.role !== 'pending' || back === '/my' || back.startsWith('/e/'))) {
      localStorage.removeItem('nc_after_login')
      navigate(back, { replace: true })
    }
  }, [profile, navigate])

  // 流量統計：公開頁面不用等登入狀態，其他頁面等知道身份後才算
  const known = onSite
    ? siteAccess === true
    : /^\/(e|r|s|my|site)(\/|$)/.test(location.pathname) || (!loading && (session ? !!profile : siteAccess !== null))
  useTraffic(
    // 官網編輯器裡的草稿預覽不算瀏覽
    isConfigured && known && !isSitePreview ? trafficPath(location.pathname, session ? profile?.role : null, siteAccess === true) : null,
    session?.user.id ?? null,
    session?.access_token ?? null,
  )

  if (!isConfigured) {
    return (
      <div className="center-card">
        <h1>尚未設定 Supabase</h1>
        <p>請設定 VITE_SUPABASE_URL 與 VITE_SUPABASE_ANON_KEY，詳見 README。</p>
      </div>
    )
  }
  // 官網沒開放時回到首頁：沒登入看到登入頁，一般成員再帶到「我的報名」
  if (onSite && !siteAccess) return siteAccess === null ? <div className="site" /> : <Navigate to="/" replace />

  // 公開頁面：官網、活動報名與票券，不需要登入
  if (/^\/(e|r|s|my|site)(\/|$)/.test(location.pathname)) {
    return (
      <>
        <Suspense fallback={<div className="site" />}>
          <Routes>
            <Route path="/e/:slug" element={<PublicEvent />} />
            <Route path="/r/:token" element={<PublicTicket />} />
            <Route path="/s/:id" element={<SurveyForm />} />
            <Route path="/my" element={<MyRegistrations />} />
            <Route path="/site" element={<SiteHome />} />
            <Route path="/site/event/:id" element={<SiteEventPage />} />
            <Route path="/site/post/:id" element={<SitePostPage />} />
            <Route path="/site/updates" element={<SiteUpdatesPage />} />
            <Route path="/site/works" element={<SiteWorksPage />} />
            <Route path="/site/works/:id" element={<SiteWorkPage />} />
            <Route path="/site/privacy" element={<PrivacyPage />} />
            <Route path="*" element={<Navigate to="/site" replace />} />
          </Routes>
        </Suspense>
        {/^\/site(\/|$)/.test(location.pathname) && <SitePet />}
      </>
    )
  }
  if (loading) return <div className="center-card">載入中…</div>
  // 沒登入：官網有開放時首頁顯示官網，其他情況（例如書籤）顯示登入
  if (!session) {
    if (location.pathname === '/' && !window.location.search.includes('code=') && siteAccess !== false) {
      if (siteAccess === null) return <div className="site" />
      return (
        <>
          <Suspense fallback={<div className="site" />}>
            <SiteHome />
          </Suspense>
          <SitePet />
        </>
      )
    }
    return <Login />
  }
  if (profileError) {
    return (
      <div className="center-card">
        <h1>無法讀取帳號</h1>
        <p className="error">{profileError}</p>
        <div className="row">
          <button onClick={refreshProfile}>重試</button>
          <button className="ghost" onClick={signOut}>
            登出
          </button>
        </div>
      </div>
    )
  }
  if (!profile) return <div className="center-card">讀取帳號資料中…</div>
  if (profile.role === 'pending') return <Pending />

  // 一般成員目前只開放報名：公開頁面以外的網址都帶到「我的報名」
  if (guestLimited) return <Navigate to="/my" replace />

  // 開放其他功能後的一般成員：所有功能、最新消息、工具人 AI、投票、問卷、作品牆、夜城街道、夜幣、個人頁面
  if (profile.role === 'guest') {
    return (
      <Routes>
        <Route path="login" element={<Navigate to="/news" replace />} />
        <Route path="street" element={streetPage} />
        <Route element={<Layout />}>
          <Route path="features" element={lazyPage(<Features />)} />
          <Route path="news" element={lazyPage(<News />)} />
          <Route path="ai" element={lazyPage(<Assistant />)} />
          <Route path="polls" element={lazyPage(<Polls />)} />
          <Route path="surveys" element={lazyPage(<Surveys />)} />
          <Route path="works" element={lazyPage(<Works />)} />
          <Route path="changelog" element={lazyPage(<Changelog />)} />
          <Route path="coins" element={lazyPage(<Coins />)} />
          <Route path="me" element={lazyPage(<Me />)} />
          <Route path="*" element={<Navigate to="/news" replace />} />
        </Route>
      </Routes>
    )
  }

  return (
    <Routes>
      <Route path="street" element={streetPage} />
      <Route
        path="jam/:id"
        element={
          <Suspense fallback={<div className="jam-screen" />}>
            <JamScreen />
          </Suspense>
        }
      />
      <Route
        path="draw/:id"
        element={
          <Suspense fallback={null}>
            <DrawScreen />
          </Suspense>
        }
      />
      <Route
        path="boards/:id"
        element={
          <Suspense fallback={<div className="center-card">載入白板…</div>}>
            <Board />
          </Suspense>
        }
      />
      {profile.role === 'admin' && (
        <Route
          path="site-editor"
          element={
            <Suspense fallback={<div className="center-card">載入中…</div>}>
              <SiteEditor />
            </Suspense>
          }
        />
      )}
      {profile.role === 'admin' && (
        <Route
          path="card"
          element={
            <Suspense fallback={<div className="center-card">載入中…</div>}>
              <Card />
            </Suspense>
          }
        />
      )}
      <Route path="login" element={<Navigate to="/" replace />} />
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="features" element={lazyPage(<Features />)} />
        <Route
          path="news"
          element={
            <Suspense fallback={<div className="skeleton" style={{ height: 260 }} />}>
              <News />
            </Suspense>
          }
        />
        <Route path="projects" element={<Projects />} />
        <Route path="projects/:id" element={<ProjectDetail />} />
        <Route path="todos" element={<Todos />} />
        <Route path="calendar" element={<Calendar />} />
        <Route path="ledger" element={<Ledger />} />
        <Route
          path="equipment"
          element={
            <Suspense fallback={<div className="skeleton" style={{ height: 260 }} />}>
              <Equipment />
            </Suspense>
          }
        />
        <Route path="boards" element={lazyPage(<Boards />)} />
        <Route path="ai" element={lazyPage(<Assistant />)} />
        <Route path="polls" element={lazyPage(<Polls />)} />
        <Route path="surveys" element={lazyPage(<Surveys />)} />
        <Route path="works" element={lazyPage(<Works />)} />
        <Route path="surveys/:id" element={lazyPage(<SurveyEditor />)} />
        <Route path="surveys/:id/results" element={lazyPage(<SurveyResults />)} />
        <Route path="activity" element={lazyPage(<Activity />)} />
        <Route path="changelog" element={lazyPage(<Changelog />)} />
        <Route path="coins" element={lazyPage(<Coins />)} />
        <Route path="me" element={lazyPage(<Me />)} />
        <Route path="members" element={profile.role === 'admin' ? <Members /> : <Navigate to="/" replace />} />
        <Route path="resources" element={profile.role === 'admin' ? lazyPage(<Resources />) : <Navigate to="/" replace />} />
        <Route path="engagement" element={profile.role === 'admin' ? lazyPage(<Engagement />) : <Navigate to="/" replace />} />
        <Route path="desk" element={lazyPage(<Desk />)} />
        <Route path="newcomers" element={profile.role === 'admin' ? lazyPage(<Newcomers />) : <Navigate to="/" replace />} />
        <Route path="insights" element={profile.role === 'admin' ? lazyPage(<Insights />) : <Navigate to="/" replace />} />
        <Route path="settings" element={profile.role === 'admin' ? <Settings /> : <Navigate to="/" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
