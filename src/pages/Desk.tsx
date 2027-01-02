import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import Suggestions from './desk/Suggestions'
import Residents from './desk/Residents'
import Reminders from './desk/Reminders'
import DeskSettings from './desk/DeskSettings'

const tabs = [
  { id: 'suggestions', label: '建議箱', admin: false, view: Suggestions },
  { id: 'residents', label: '住客申請', admin: false, view: Residents },
  { id: 'reminders', label: '定期提醒', admin: true, view: Reminders },
  { id: 'settings', label: '設定', admin: true, view: DeskSettings },
]

/** Discord 服務台：建議箱、住客申請、定期提醒（0097） */
export default function Desk() {
  const { profile } = useAuth()
  const [params, setParams] = useSearchParams()
  const shown = tabs.filter((t) => !t.admin || profile?.role === 'admin')
  const tab = shown.find((t) => t.id === params.get('tab')) ?? shown[0]
  const View = tab.view

  return (
    <section className="engage">
      <div className="page-head">
        <div>
          <h1>Discord 服務台</h1>
          <p className="muted page-sub">成員在 Discord 按按鈕送出的建議和入住申請，都會整理到這裡。</p>
        </div>
      </div>
      <div className="tabs desk-tabs" role="tablist">
        {shown.map((t) => (
          <button key={t.id} role="tab" aria-selected={t === tab} className={t === tab ? 'on' : ''} onClick={() => setParams({ tab: t.id }, { replace: true })}>
            {t.label}
          </button>
        ))}
      </div>
      <View />
    </section>
  )
}
