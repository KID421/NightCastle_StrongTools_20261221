import { Link } from 'react-router-dom'
import { Ticket } from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import { useOpenEvents } from '../lib/openEvents'
import { useSiteAccess } from '../lib/siteAccess'

export default function Login() {
  const { signIn } = useAuth()
  const siteOpen = useSiteAccess()
  const events = useOpenEvents()
  return (
    <div className="center-card">
      <img className="login-logo" src="./icons/logo-224.webp" alt="" />
      <h1>夜城工具人平台</h1>
      <p>登入後可以報名活動、查看自己的報名和票券，夥伴還能使用內部工具</p>
      <button className="discord" onClick={signIn}>
        使用 Discord 登入
      </button>
      {events.map((e) => (
        <Link key={e.slug} to={`/e/${e.slug}`} className="button-like login-event">
          <Ticket size={15} /> {e.name} 報名頁
        </Link>
      ))}
      <p className="small-text" style={{ marginTop: '1rem' }}>
        {siteOpen && (
          <>
            <Link to="/site" className="link">
              看看夜城官網
            </Link>
            {' · '}
          </>
        )}
        <Link to="/my" className="link">
          我的報名
        </Link>
        {' · '}
        <Link to="/site/privacy" className="link">
          隱私權政策
        </Link>
      </p>
    </div>
  )
}
