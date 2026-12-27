import { useCallback, useEffect, useState } from 'react'
import GuildSettings from './settings/GuildSettings'
import DiscordSyncSettings from './settings/DiscordSyncSettings'
import SiteSettings from './settings/SiteSettings'
import YoutubeSettings from './settings/YoutubeSettings'
import SoundSettings from './settings/SoundSettings'
import StreetEventSettings from './settings/StreetEventSettings'
import ThumbSettings from './settings/ThumbSettings'
import InvoiceSettings from './settings/InvoiceSettings'
import { Bell, CheckCircle2, Eye, EyeOff, Send, Sun, XCircle } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useUI } from '../lib/ui'

interface NotifySettings {
  enabled: boolean
  webhook_url: string | null
  events: Record<string, boolean>
  digest_hour: number
  site_url: string
}

interface SendResult {
  id: number
  status_code: number | null
  error_msg: string | null
  created: string
}

const eventOptions: { key: string; label: string; hint: string }[] = [
  { key: 'todo_assigned', label: '待辦被指派', hint: '會 @ 被指派的人（自己指派給自己不通知）' },
  { key: 'event_created', label: '新增行程', hint: '行事曆新增活動時' },
  { key: 'project_created', label: '新增活動專案', hint: '會 @ 活動負責人' },
  { key: 'advance_created', label: '成員登記代墊', hint: '提醒管理員有代墊等著還款' },
  { key: 'reimbursed', label: '夜城還款給成員', hint: '會 @ 收到還款的人' },
  { key: 'registration', label: '活動新報名', hint: '有人完成報名或付款時' },
  { key: 'news', label: '發布最新消息', hint: '有人發布最新消息時，會 @ 文中標記的人' },
  { key: 'post_mention', label: '日誌中被標記', hint: '在活動日誌裡被 @ 時通知本人' },
  { key: 'mention', label: '說明中被標記', hint: '在待辦、行程、活動專案的說明裡被 @ 時通知本人' },
  { key: 'daily_digest', label: '每日提醒', hint: '逾期、今天、明天到期的待辦，以及今明兩天的行程' },
]

const WEBHOOK_RE = /^https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/

export default function Settings() {
  const { toast } = useUI()
  const [s, setS] = useState<NotifySettings | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [show, setShow] = useState(false)
  const [saving, setSaving] = useState(false)
  const [results, setResults] = useState<SendResult[]>([])

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('notify_settings').select('*').maybeSingle()
    if (error) setError(error.message)
    else if (!data) setError('找不到通知設定，請先在 Supabase 執行 0010_discord_notify.sql')
    else setS(data as NotifySettings)
  }, [])

  const loadResults = useCallback(async () => {
    const { data } = await supabase.rpc('discord_recent_results')
    setResults((data as SendResult[]) ?? [])
  }, [])

  useEffect(() => {
    void load()
    void loadResults()
  }, [load, loadResults])

  if (error) {
    return (
      <section>
        <div className="page-head">
          <h1>通知設定</h1>
        </div>
        <p className="error">{error}</p>
      </section>
    )
  }
  if (!s) return <div className="skeleton" style={{ height: 300 }} />

  const set = <K extends keyof NotifySettings>(k: K, v: NotifySettings[K]) => setS({ ...s, [k]: v })
  const urlOk = !s.webhook_url || WEBHOOK_RE.test(s.webhook_url.trim())

  const save = async () => {
    if (!urlOk) return toast('Webhook 網址格式不對，請從 Discord 複製完整網址', 'error')
    if (s.enabled && !s.webhook_url) return toast('請先貼上 Webhook 網址', 'error')
    setSaving(true)
    const { error } = await supabase
      .from('notify_settings')
      .update({
        enabled: s.enabled,
        webhook_url: s.webhook_url?.trim() || null,
        events: s.events,
        digest_hour: s.digest_hour,
        site_url: s.site_url.trim(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', true)
    setSaving(false)
    if (error) return toast(error.message, 'error')
    toast('已儲存通知設定')
  }

  const run = async (fn: 'discord_test' | 'discord_digest_now', ok: string) => {
    await save()
    const { data, error } = await supabase.rpc(fn)
    if (error) return toast(error.message, 'error')
    if (data == null)
      return toast(fn === 'discord_digest_now' ? '今明兩天沒有需要提醒的事項' : '沒有送出，請確認 Webhook 網址')
    toast(ok)
    setTimeout(() => void loadResults(), 2500)
  }

  return (
    <section className="settings-page">
      <div className="page-head">
        <div>
          <h1>通知設定</h1>
          <p className="muted page-sub">把待辦、行程、代墊等動態自動發到夜城 Discord 頻道。</p>
        </div>
        <button onClick={save} disabled={saving}>
          {saving ? '儲存中…' : '儲存設定'}
        </button>
      </div>

      <div className="panel settings-block">
        <div className="settings-row">
          <span className="settings-icon">
            <Bell size={18} />
          </span>
          <div className="settings-text">
            <strong>Discord 通知</strong>
            <small className="muted">關閉時不會送出任何通知（測試訊息除外）</small>
          </div>
          <label className="switch">
            <input type="checkbox" checked={s.enabled} onChange={(e) => set('enabled', e.target.checked)} />
            <span />
          </label>
        </div>

        <label className="prop-label" htmlFor="webhook">
          Webhook 網址
        </label>
        <div className="row-left">
          <input
            id="webhook"
            className="grow"
            type={show ? 'text' : 'password'}
            placeholder="https://discord.com/api/webhooks/…"
            value={s.webhook_url ?? ''}
            onChange={(e) => set('webhook_url', e.target.value)}
            autoComplete="off"
          />
          <button
            className="icon-btn"
            type="button"
            aria-label={show ? '隱藏' : '顯示'}
            onClick={() => setShow((v) => !v)}
          >
            {show ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
        {!urlOk && (
          <p className="error small-text">網址格式不對，應該像 https://discord.com/api/webhooks/數字/英數字</p>
        )}
        <details className="howto">
          <summary>怎麼取得 Webhook 網址？</summary>
          <ol>
            <li>在 Discord 對要接收通知的頻道按「編輯頻道」（齒輪）。</li>
            <li>選「整合」→「Webhook」→「新 Webhook」。</li>
            <li>取個名字（例如「夜城工具人」），按「複製 Webhook 網址」。</li>
            <li>貼到上面的欄位，按「傳送測試訊息」確認。</li>
          </ol>
          <p className="muted small-text">Webhook 網址只有管理員看得到。網址外流的話，到 Discord 刪掉重建一個即可。</p>
        </details>

        <div className="row-left wrap">
          <button className="ghost" onClick={() => run('discord_test', '已送出測試訊息，去 Discord 看看')}>
            <Send size={15} /> 傳送測試訊息
          </button>
          <button className="ghost" onClick={() => run('discord_digest_now', '已送出今天的提醒')}>
            <Sun size={15} /> 立即送出每日提醒
          </button>
        </div>
      </div>

      <div className="panel settings-block">
        <h3>要通知哪些事</h3>
        {eventOptions.map((o) => (
          <label key={o.key} className="settings-row clickable">
            <div className="settings-text">
              <strong>{o.label}</strong>
              <small className="muted">{o.hint}</small>
            </div>
            <span className="switch">
              <input
                type="checkbox"
                checked={s.events[o.key] ?? false}
                onChange={(e) => set('events', { ...s.events, [o.key]: e.target.checked })}
              />
              <span />
            </span>
          </label>
        ))}
        <div className="props">
          <span className="prop-label">每日提醒時間</span>
          <select value={s.digest_hour} onChange={(e) => set('digest_hour', Number(e.target.value))}>
            {Array.from({ length: 24 }, (_, h) => (
              <option key={h} value={h}>
                每天 {String(h).padStart(2, '0')}:00（台灣時間）
              </option>
            ))}
          </select>
          <span className="prop-label">網站網址</span>
          <input value={s.site_url} onChange={(e) => set('site_url', e.target.value)} />
        </div>
        <p className="muted small-text">
          成員用 Discord 登入過，通知裡就會直接 @ 到本人。網站網址用來產生通知裡的連結。
        </p>
      </div>

      <div className="panel settings-block">
        <div className="panel-head">
          <h3>最近送出結果</h3>
          <button className="ghost small" onClick={() => void loadResults()}>
            重新整理
          </button>
        </div>
        {results.length === 0 && <div className="empty-state small">還沒有送出紀錄</div>}
        <ul className="result-list">
          {results.map((r) => {
            const ok = r.status_code != null && r.status_code >= 200 && r.status_code < 300
            return (
              <li key={r.id}>
                {ok ? <CheckCircle2 size={15} className="pos" /> : <XCircle size={15} className="neg" />}
                <span>
                  {ok ? '成功' : r.status_code ? `失敗（HTTP ${r.status_code}）` : `失敗：${r.error_msg ?? '未知錯誤'}`}
                </span>
                <span style={{ flex: 1 }} />
                <small className="muted">{new Date(r.created).toLocaleString('zh-TW', { hour12: false })}</small>
              </li>
            )
          })}
        </ul>
        <p className="muted small-text">
          Supabase 只保留最近幾小時的送出紀錄。HTTP 404 代表 Webhook 已被刪除，請重新建立。
        </p>
      </div>

      <GuildSettings />
      <DiscordSyncSettings />
      <SiteSettings />
      <YoutubeSettings />
      <SoundSettings />
      <StreetEventSettings />
      <ThumbSettings />
      <InvoiceSettings />
    </section>
  )
}
