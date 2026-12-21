import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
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
import { lazy, Suspense } from 'react'

// 最新消息含編輯器，點進去才載入
const News = lazy(() => import('./pages/News'))
import PublicEvent from './pages/public/PublicEvent'
import PublicTicket from './pages/public/PublicTicket'

export default function App() {
  const { session, profile, loading, profileError, refreshProfile, signOut } = useAuth()
  const location = useLocation()

  if (!isConfigured) {
    return (
      <div className="center-card">
        <h1>尚未設定 Supabase</h1>
        <p>請設定 VITE_SUPABASE_URL 與 VITE_SUPABASE_ANON_KEY，詳見 README。</p>
      </div>
    )
  }
  // 公開頁面：活動報名與票券，不需要登入
  if (/^\/(e|r)\//.test(location.pathname)) {
    return (
      <Routes>
        <Route path="/e/:slug" element={<PublicEvent />} />
        <Route path="/r/:token" element={<PublicTicket />} />
      </Routes>
    )
  }
  if (loading) return <div className="center-card">載入中…</div>
  if (!session) return <Login />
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

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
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
        <Route path="members" element={profile.role === 'admin' ? <Members /> : <Navigate to="/" replace />} />
        <Route path="settings" element={profile.role === 'admin' ? <Settings /> : <Navigate to="/" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
