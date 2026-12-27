import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'

export default function Login() {
  const { signIn } = useAuth()
  return (
    <div className="center-card">
      <img className="login-logo" src="./icons/logo-224.webp" alt="" />
      <h1>夜城工具人平台</h1>
      <p>登入後可以投票、填問卷、玩夜城街道，夥伴還能使用內部工具</p>
      <button className="discord" onClick={signIn}>
        使用 Discord 登入
      </button>
      <p className="small-text">
        <Link to="/site" className="link">
          看看夜城官網 →
        </Link>
      </p>
    </div>
  )
}
