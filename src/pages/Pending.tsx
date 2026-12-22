import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'

export default function Pending() {
  const { profile, signOut, refreshProfile } = useAuth()
  return (
    <div className="center-card">
      <h1>等待開通</h1>
      <p>嗨 {profile?.display_name ?? ''}，你的帳號已建立，請等管理員開通權限。</p>
      <p>
        有報名活動？<Link to="/my" className="link">到「我的報名」看票券</Link>
      </p>
      <div className="row">
        <button onClick={refreshProfile}>重新檢查</button>
        <button className="ghost" onClick={signOut}>
          登出
        </button>
      </div>
    </div>
  )
}
