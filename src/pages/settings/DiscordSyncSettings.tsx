import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, RefreshCw, TriangleAlert, UserPlus, XCircle } from 'lucide-react'
import { supabase, supabaseAnonKey, supabaseUrl } from '../../lib/supabase'
import { formatDateTime } from '../../lib/date'
import { useUI } from '../../lib/ui'

interface SyncSettings {
  enabled: boolean
  events_public: boolean
  counts_public: boolean
}

interface SyncState {
  app_id: string | null
  bot_name: string | null
  guild_name: string | null
  members: number | null
  online: number | null
  last_run_at: string | null
  last_ok_at: string | null
  error: string | null
  warnings: string[]
}

// 檢視頻道：判斷活動辦在公開還是非公開頻道，機器人只需要這個權限
const PERMISSIONS = 1024
const STATE_COLUMNS =
  'app_id, bot_name, guild_name, members, online, last_run_at, last_ok_at, error, warnings'

const toggles: { key: 'events_public' | 'counts_public'; label: string; hint: string }[] = [
  { key: 'events_public', label: '官網顯示 Discord 活動', hint: '辦在非公開頻道的活動不會顯示；單一活動可以在行事曆點開後隱藏' },
  { key: 'counts_public', label: '官網顯示成員人數', hint: 'Discord 提供的約略人數' },
]

async function callSync(): Promise<{ enabled: boolean; events: number }> {
  const { data: s } = await supabase.auth.getSession()
  let res: Response
  try {
    res = await fetch(`${supabaseUrl}/functions/v1/discord-sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${s.session?.access_token ?? ''}`,
      },
      body: '{}',
    })
  } catch {
    throw new Error('連不到同步程式，請確認已部署 discord-sync Edge Function，並關閉 Verify JWT')
  }
  const data = await res.json().catch(() => ({}))
  if (res.status === 404) throw new Error('找不到同步程式，請先部署 discord-sync Edge Function')
  if (!res.ok) throw new Error(data.error ?? `同步程式錯誤（${res.status}）`)
  return data
}

/** 從夜城 Discord 同步活動與人數（0035、0036） */
export default function DiscordSyncSettings() {
  const { toast } = useUI()
  const [s, setS] = useState<SyncSettings | null>(null)
  const [state, setState] = useState<SyncState | null>(null)
  const [missing, setMissing] = useState(false)
  const [busy, setBusy] = useState<'save' | 'sync' | null>(null)
  const [error, setError] = useState<string | null>(null)

  const loadState = useCallback(async () => {
    const { data } = await supabase.from('discord_state').select(STATE_COLUMNS).maybeSingle()
    setState(data as SyncState | null)
  }, [])

  useEffect(() => {
    void supabase
      .from('discord_sync')
      .select('enabled, events_public, counts_public')
      .maybeSingle()
      .then(({ data, error }) => {
        if (error || !data) setMissing(true)
        else setS(data as SyncSettings)
      })
    void loadState()
  }, [loadState])

  const sync = async () => {
    setBusy('sync')
    setError(null)
    try {
      const r = await callSync()
      toast(
        !r.enabled
          ? '連線正常'
          : `同步完成，目前有 ${r.events} 個活動`,
      )
    } catch (e) {
      setError((e as Error).message)
    }
    await loadState()
    setBusy(null)
  }

  const save = async () => {
    if (!s) return
    setBusy('save')
    const { error } = await supabase
      .from('discord_sync')
      .update({ ...s, updated_at: new Date().toISOString() })
      .eq('id', true)
    setBusy(null)
    if (error) return toast(error.message, 'error')
    toast('已儲存 Discord 同步設定')
    if (s.enabled) await sync()
  }

  const head = (
    <div className="settings-row">
      <span className="settings-icon">
        <RefreshCw size={18} />
      </span>
      <div className="settings-text">
        <strong>Discord 同步</strong>
        <small className="muted">每天晚上 8 點讀取夜城 Discord 的活動和人數，更新到行事曆與官網。不讀取任何訊息</small>
      </div>
      {s && (
        <label className="switch">
          <input
            type="checkbox"
            aria-label="開啟 Discord 同步"
            checked={s.enabled}
            onChange={(e) => setS({ ...s, enabled: e.target.checked })}
          />
          <span />
        </label>
      )}
    </div>
  )

  if (missing) {
    return (
      <div className="panel settings-block">
        {head}
        <p className="muted small-text">請先在 Supabase 執行 0035_discord_sync 的 SQL。</p>
      </div>
    )
  }
  if (!s) return null

  const problem = error ?? state?.error
  const connected = Boolean(state?.guild_name && state.last_ok_at)
  const invite = state?.app_id
    ? `https://discord.com/oauth2/authorize?client_id=${state.app_id}&scope=bot&permissions=${PERMISSIONS}`
    : null

  return (
    <div className="panel settings-block">
      {head}

      {problem ? (
        <p className="error small-text dc-status">
          <XCircle size={15} /> {problem}
        </p>
      ) : connected ? (
        <p className="small-text dc-status">
          <CheckCircle2 size={15} className="pos" /> {state!.bot_name} 已連到「{state!.guild_name}」
          {state!.members != null && `，${state!.members.toLocaleString('zh-TW')} 位成員`}。上次更新{' '}
          {formatDateTime(state!.last_ok_at!)}
        </p>
      ) : (
        <p className="muted small-text">還沒連線。照下面的步驟設定好之後，按「檢查連線」。</p>
      )}
      {!problem &&
        state?.warnings.map((w) => (
          <p key={w} className="warn-text small-text dc-status">
            <TriangleAlert size={15} /> {w}
          </p>
        ))}

      <div className="row-left wrap">
        <button className="ghost" onClick={sync} disabled={busy !== null}>
          <RefreshCw size={15} className={busy === 'sync' ? 'spin' : ''} />{' '}
          {busy === 'sync' ? '連線中…' : connected && s.enabled ? '立即同步' : '檢查連線'}
        </button>
        {invite && (!connected || problem) && (
          <a className="button-link" href={invite} target="_blank" rel="noreferrer noopener">
            <UserPlus size={15} /> 邀請機器人
          </a>
        )}
      </div>

      <details className="howto" open={!connected}>
        <summary>怎麼設定機器人？</summary>
        <ol>
          <li>
            到{' '}
            <a className="link" href="https://discord.com/developers/applications" target="_blank" rel="noreferrer noopener">
              Discord Developer Portal
            </a>
            ，打開夜城登入用的那個應用程式，選左側「Bot」。
          </li>
          <li>按「Reset Token」並複製 Token。同一頁的三個 Privileged Gateway Intents 都不用打開。</li>
          <li>到 Supabase 的 Edge Functions → Secrets，新增 DISCORD_BOT_TOKEN，值貼上 Token。Token 等於機器人的密碼，不要貼到其他地方。</li>
          <li>在 Edge Functions 新增名為 discord-sync 的函式，貼上程式後部署，再把 Verify JWT 關掉。</li>
          <li>確認上方「夜城 Discord 伺服器」已填伺服器 ID，按「檢查連線」，再按「邀請機器人」加入夜城，最後再檢查一次。</li>
          <li>打開右上角的開關，按「儲存同步設定」。臨時新增或取消活動時，可以按「立即同步」馬上更新。</li>
        </ol>
      </details>

      {toggles.map((t) => (
        <label key={t.key} className="settings-row clickable">
          <div className="settings-text">
            <strong>{t.label}</strong>
            <small className="muted">{t.hint}</small>
          </div>
          <span className="switch">
            <input type="checkbox" checked={s[t.key]} onChange={(e) => setS({ ...s, [t.key]: e.target.checked })} />
            <span />
          </span>
        </label>
      ))}

      <div className="row-left">
        <button onClick={save} disabled={busy !== null}>
          {busy === 'save' ? '儲存中…' : '儲存同步設定'}
        </button>
      </div>
    </div>
  )
}
