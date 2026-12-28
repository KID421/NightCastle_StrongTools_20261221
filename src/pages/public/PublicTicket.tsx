import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { Ticket, UserCheck } from 'lucide-react'
import { isStaff, supabase } from '../../lib/supabase'
import type { TicketData } from '../../lib/registration'
import { deviceTickets, saveDeviceTicket } from '../../lib/myRegs'
import { useAuth } from '../../auth/AuthProvider'
import RegCard from '../../components/RegCard'

/**
 * 票券連結 #/r/:token（入場 QR Code、付款完成後、主辦傳給報名者的連結都是這個網址）。
 * 自己的票直接帶到「我的報名」；夥伴掃碼報到，或打開還沒加到自己帳號的票時，才在這裡顯示。
 */
export default function PublicTicket() {
  const { token = '' } = useParams()
  const navigate = useNavigate()
  const { session, profile, loading } = useAuth()
  const [t, setT] = useState<TicketData | null>(null)
  const [missing, setMissing] = useState(false)
  const [mine, setMine] = useState<boolean | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [checkMsg, setCheckMsg] = useState<string | null>(null)
  const staff = isStaff(profile?.role)
  const userId = session?.user.id

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('registration_ticket', { p_token: token })
    if (error || !data) return setMissing(true)
    setT(data as TicketData)
  }, [token])

  useEffect(() => {
    void load()
  }, [load])

  // 夥伴要能在這裡辦理報到，所以不帶走
  useEffect(() => {
    if (loading) return
    let alive = true
    const check = async () => {
      if (staff) return false
      if (deviceTickets().includes(token)) return true
      if (!userId) return false
      const { data } = await supabase.rpc('my_registrations', { p_tokens: [] })
      return ((data as { token: string }[] | null) ?? []).some((r) => r.token === token)
    }
    void check().then((v) => alive && setMine(v))
    return () => {
      alive = false
    }
  }, [loading, staff, userId, token])

  if (missing) {
    return (
      <div className="public-shell">
        <div className="center-card">
          <h1>找不到這張票</h1>
          <p className="muted">請確認網址是否完整。</p>
        </div>
      </div>
    )
  }
  if (mine) return <Navigate to="/my" replace />
  if (!t || mine === null) return <div className="public-shell" />

  const valid = t.status === 'paid' || t.status === 'free'

  // 登入時存到帳號，沒登入時存在這台裝置
  const keep = async () => {
    setError(null)
    if (session) {
      const { error } = await supabase.rpc('claim_registration', { p_token: token })
      if (error) return setError(error.message)
    } else saveDeviceTicket(token)
    navigate('/my')
  }

  const checkIn = async () => {
    const { data, error } = await supabase.rpc('check_in', { p_token: token })
    if (error) return setCheckMsg(error.message)
    const r = data as { already: boolean; name: string }
    setCheckMsg(r.already ? `${r.name} 之前已經報到過了` : `${r.name} 報到完成`)
    void load()
  }

  return (
    <div className="public-shell">
      <div className="my-regs">
        <div className="my-regs-head">
          <h1>活動票券</h1>
          <Link to="/my" className="public-brand-link">
            <Ticket size={15} /> 我的報名
          </Link>
        </div>
        <RegCard token={token} t={t} onChange={load}>
          {/* 夥伴常從名單打開別人的票，不顯示，避免誤加到自己的帳號 */}
          {!staff && (
            <p className="center small-text">
              <button type="button" className="link-button small-text" onClick={keep}>
                加到我的報名
              </button>
            </p>
          )}
          {error && <p className="error">{error}</p>}
          {staff && valid && (
            <div className="ticket-staff">
              <button onClick={checkIn} disabled={Boolean(t.checked_in_at)}>
                <UserCheck size={16} /> {t.checked_in_at ? '已報到' : '工作人員：辦理報到'}
              </button>
              {checkMsg && <p className="small-text">{checkMsg}</p>}
            </div>
          )}
        </RegCard>
      </div>
    </div>
  )
}
