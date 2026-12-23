import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import AskTab from './assistant/AskTab'
import DocsTab from './assistant/DocsTab'
import LogTab from './assistant/LogTab'
import SettingsTab from './assistant/SettingsTab'

const tabs = { ask: '提問', docs: '資料', log: '大家問了什麼', settings: '設定' }
type Tab = keyof typeof tabs

/** 工具人 AI：登入的人都能提問，管理員多了餵資料、看提問紀錄與設定 */
export default function Assistant() {
  const { profile } = useAuth()
  const admin = profile?.role === 'admin'
  const [params, setParams] = useSearchParams()
  const wanted = params.get('tab')
  const tab: Tab = admin && wanted && wanted in tabs ? (wanted as Tab) : 'ask'

  return (
    <section className="ai-page">
      <div className="page-head">
        <div>
          <h1>工具人 AI</h1>
          <p className="muted page-sub">根據夜城整理的資料回答問題。AI 可能會答錯，重要的事請再跟管理員確認。</p>
        </div>
      </div>
      {admin && (
        <div className="tabs">
          {(Object.keys(tabs) as Tab[]).map((t) => (
            <button key={t} className={tab === t ? 'on' : ''} onClick={() => setParams({ tab: t }, { replace: true })}>
              {tabs[t]}
            </button>
          ))}
        </div>
      )}
      {tab === 'ask' && <AskTab admin={admin} />}
      {tab === 'docs' && <DocsTab />}
      {tab === 'log' && <LogTab />}
      {tab === 'settings' && <SettingsTab />}
    </section>
  )
}
