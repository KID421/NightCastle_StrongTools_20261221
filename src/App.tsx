import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './auth/AuthProvider'
import { isConfigured } from './lib/supabase'
import Layout from './components/Layout'
import Login from './pages/Login'
import Pending from './pages/Pending'
import Dashboard from './pages/Dashboard'
import Members from './pages/Members'
import ComingSoon from './pages/ComingSoon'

export default function App() {
  const { session, profile, loading } = useAuth()

  if (!isConfigured) {
    return (
      <div className="center-card">
        <h1>尚未設定 Supabase</h1>
        <p>請設定 VITE_SUPABASE_URL 與 VITE_SUPABASE_ANON_KEY，詳見 README。</p>
      </div>
    )
  }
  if (loading) return <div className="center-card">載入中…</div>
  if (!session) return <Login />
  if (!profile) return <div className="center-card">讀取帳號資料中…</div>
  if (profile.role === 'pending') return <Pending />

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="todos" element={<ComingSoon title="待辦" />} />
        <Route path="calendar" element={<ComingSoon title="行事曆" />} />
        <Route path="ledger" element={<ComingSoon title="記帳" />} />
        <Route
          path="members"
          element={profile.role === 'admin' ? <Members /> : <Navigate to="/" replace />}
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
