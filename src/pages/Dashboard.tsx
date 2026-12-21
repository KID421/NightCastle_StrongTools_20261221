import { useAuth } from '../auth/AuthProvider'

export default function Dashboard() {
  const { profile } = useAuth()
  return (
    <section>
      <h1>歡迎回來，{profile?.display_name ?? '夥伴'}</h1>
      <p className="muted">待辦、行事曆和記帳功能即將上線。</p>
    </section>
  )
}
