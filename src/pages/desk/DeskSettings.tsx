import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, Plug, Send, TriangleAlert, UserPlus, XCircle } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { botInvite, callBot, needDeskSql, toId, type BotChannel } from '../../lib/discordBot'
import { formatDateTime } from '../../lib/date'
import { useUI } from '../../lib/ui'
import ChannelSelect from './ChannelSelect'

interface Form {
  suggest_thread_id: string
  resident_role_id: string
  resident_rules: string
  remind_title: string
  remind_text: string
  remind_text_adult: string
}
type Panel = { channel_id: string; message_id: string } | null
interface Status {
  connected_at: string | null
  suggest_panel: Panel
  resident_panel: Panel
  reg_panel: Panel
}
interface RegEvent {
  id: string
  name: string
}

const panels = [
  { kind: 'suggest', column: 'suggest_panel', name: '建議箱', hint: '按下後填主題和內容' },
  { kind: 'resident', column: 'resident_panel', name: '住客登記', hint: '申請人的私人討論串會開在這個頻道底下' },
  { kind: 'reg', column: 'reg_panel', name: '報名與點餐', hint: '機器人私下給本人專用連結，手機不用登入' },
] as const

export default function DeskSettings() {
  const { toast, confirm } = useUI()
  const [form, setForm] = useState<Form | null>(null)
  const [status, setStatus] = useState<Status | null>(null)
  const [error, setError] = useState('')
  const [problem, setProblem] = useState('')
  const [missing, setMissing] = useState<string[] | null>(null)
  const [appId, setAppId] = useState('')
  const [channels, setChannels] = useState<BotChannel[] | null>(null)
  const [pick, setPick] = useState<Record<string, string>>({})
  const [regProjects, setRegProjects] = useState<string[]>([])
  const [regEvents, setRegEvents] = useState<RegEvent[]>([])
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(async (withForm: boolean) => {
    const { data, error } = await supabase
      .from('bot_settings')
      .select('suggest_thread_id, resident_role_id, resident_rules, remind_title, remind_text, remind_text_adult, connected_at, suggest_panel, resident_panel, reg_panel, reg_projects')
      .maybeSingle()
    if (error || !data) return setError(error?.code === '42703' ? '請先在 Supabase 執行 0099_reg_links 的 SQL。' : error ? needDeskSql(error) : '讀不到設定，請重新整理')
    const { connected_at, suggest_panel, resident_panel, reg_panel, reg_projects, ...rest } = data as Status & { reg_projects: string[] } & Record<keyof Form, string | null>
    setStatus({ connected_at, suggest_panel, resident_panel, reg_panel })
    setRegProjects(reg_projects)
    if (withForm) setForm({ ...rest, suggest_thread_id: rest.suggest_thread_id ?? '', resident_role_id: rest.resident_role_id ?? '' } as Form)
  }, [])
  const loadChannels = useCallback(
    () =>
      callBot<{ channels: BotChannel[] }>('channels').then(
        (r) => setChannels(r.channels),
        () => setChannels([]),
      ),
    [],
  )
  useEffect(() => {
    void load(true)
    void loadChannels()
    void supabase
      .from('projects')
      .select('id, name')
      .eq('reg_enabled', true)
      .not('reg_slug', 'is', null)
      .order('starts_on')
      .then(({ data }) => setRegEvents((data as RegEvent[] | null) ?? []))
  }, [load, loadChannels])

  const connect = async () => {
    setBusy('connect')
    setProblem('')
    try {
      const r = await callBot<{ missing: string[]; app_id: string }>('connect')
      setMissing(r.missing)
      setAppId(r.app_id)
      toast(r.missing.length ? '已連接，但機器人還缺少權限' : '已連接 Discord，權限都齊全')
      void loadChannels()
    } catch (e) {
      setProblem((e as Error).message)
    }
    await load(false)
    setBusy(null)
  }

  const send = async (p: (typeof panels)[number]) => {
    const id = toId(pick[p.kind] ?? '')
    if (!id) return toast('請選擇頻道', 'error')
    const name = channels?.find((c) => c.id === id)?.name ?? id
    const body = status?.[p.column] ? '舊的那則按鈕會刪掉，換成新的。' : '頻道裡的人馬上就看得到，也可以開始使用。'
    if (!(await confirm({ title: `把${p.name}按鈕發到 #${name}？`, body, okLabel: '發送' }))) return
    setBusy(p.kind)
    try {
      await callBot('panel', { kind: p.kind, channel: id })
      toast(`已在 #${name} 發送${p.name}按鈕`)
    } catch (e) {
      toast((e as Error).message, 'error')
    }
    await load(false)
    setBusy(null)
  }

  const toggleEvent = async (id: string, on: boolean) => {
    const next = on ? [...regProjects, id] : regProjects.filter((x) => x !== id)
    setRegProjects(next)
    setBusy('events')
    const { error } = await supabase.from('bot_settings').update({ reg_projects: next }).eq('id', true)
    setBusy(null)
    if (error) {
      setRegProjects(regProjects)
      toast(error.message, 'error')
    } else toast('已儲存')
  }

  const save = async () => {
    if (!form) return
    const ids = { suggest_thread_id: toId(form.suggest_thread_id), resident_role_id: toId(form.resident_role_id) }
    if ((form.suggest_thread_id.trim() && !ids.suggest_thread_id) || (form.resident_role_id.trim() && !ids.resident_role_id))
      return toast('討論串和身分組要填 Discord ID', 'error')
    setBusy('save')
    const { error } = await supabase
      .from('bot_settings')
      .update({ ...form, ...ids })
      .eq('id', true)
    setBusy(null)
    toast(error ? error.message : '已儲存', error ? 'error' : undefined)
  }

  if (error) return <div className="empty-state">{error}</div>
  if (!form || !status) return <div className="skeleton" style={{ height: 320 }} />
  const field = (key: keyof Form) => ({
    value: form[key],
    onChange: (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value }),
  })

  return (
    <>
      <div className="panel settings-block">
        <h3>1. 連接 Discord</h3>
        {problem ? (
          <p className="error small-text dc-status">
            <XCircle size={15} /> {problem}
          </p>
        ) : status.connected_at ? (
          <p className="small-text dc-status">
            <CheckCircle2 size={15} className="pos" /> 已連接（{formatDateTime(status.connected_at)}）
          </p>
        ) : (
          <p className="muted small-text">部署好 discord-bot 之後按「連接 Discord」，按鈕和表單就會傳到平台。</p>
        )}
        {missing && missing.length > 0 && (
          <p className="warn-text small-text dc-status">
            <TriangleAlert size={15} /> 機器人還缺少：{missing.join('、')}。按「補上權限」，授權後再檢查一次。
          </p>
        )}
        <div className="row-left wrap">
          <button className={status.connected_at ? 'ghost' : ''} disabled={busy !== null} onClick={() => void connect()}>
            <Plug size={15} /> {busy === 'connect' ? '連接中…' : status.connected_at ? '重新檢查' : '連接 Discord'}
          </button>
          {missing && missing.length > 0 && (
            <a className="button-link" href={botInvite(appId)} target="_blank" rel="noreferrer noopener">
              <UserPlus size={15} /> 補上權限
            </a>
          )}
        </div>
      </div>

      <div className="panel settings-block">
        <h3>2. 發送按鈕</h3>
        {panels.map((p) => {
          const now = status[p.column]
          return (
            <div key={p.kind} className="desk-panel">
              <div className="settings-text">
                <strong>{p.name}</strong>
                <small className="muted">
                  {p.hint}
                  {now && `．目前在 #${channels?.find((c) => c.id === now.channel_id)?.name ?? now.channel_id}`}
                </small>
              </div>
              <ChannelSelect channels={channels} value={pick[p.kind] ?? ''} onChange={(v) => setPick({ ...pick, [p.kind]: v })} />
              <button className="ghost" disabled={busy !== null || !status.connected_at || !pick[p.kind]} onClick={() => void send(p)}>
                <Send size={15} /> {busy === p.kind ? '發送中…' : now ? '重新發送' : '發送'}
              </button>
            </div>
          )
        })}
        <div className="desk-reg-events">
          <strong>「報名與點餐」可以報名的活動</strong>
          {regEvents.map((e) => (
            <label key={e.id}>
              <input
                type="checkbox"
                checked={regProjects.includes(e.id)}
                disabled={busy !== null}
                onChange={(ev) => void toggleEvent(e.id, ev.target.checked)}
              />
              <span>{e.name}</span>
            </label>
          ))}
          <small className="muted">
            {regEvents.length ? '改了馬上生效，不用重新發送按鈕。' : '目前沒有開放報名的活動。'}已經報名的人不受影響，按下後一定拿得到自己的票券連結。
          </small>
        </div>
        <p className="muted small-text">舊機器人發的按鈕還是會傳到舊機器人，換好之後請在 Discord 刪掉那幾則訊息。</p>
      </div>

      <div className="panel settings-block desk-form-col">
        <h3>3. 內容</h3>
        <label>
          建議要貼到哪個討論串（ID，留空就只存在平台）
          <input {...field('suggest_thread_id')} inputMode="numeric" />
        </label>
        <label>
          有新申請時標記哪個身分組（ID，留空就不標記）
          <input {...field('resident_role_id')} inputMode="numeric" />
        </label>
        <label>
          樓層規範
          <textarea rows={10} maxLength={3800} {...field('resident_rules')} />
        </label>
        <label>
          提醒標題
          <input maxLength={200} {...field('remind_title')} />
        </label>
        <label>
          提醒內容
          <textarea rows={5} maxLength={2000} {...field('remind_text')} />
        </label>
        <label>
          提醒內容（18 禁樓層）
          <textarea rows={5} maxLength={2000} {...field('remind_text_adult')} />
        </label>
        <p className="muted small-text">{'內容可以用 Discord 的寫法，<#頻道ID> 會變成頻道連結。'}</p>
        <div className="row-left">
          <button disabled={busy !== null} onClick={() => void save()}>
            {busy === 'save' ? '儲存中…' : '儲存'}
          </button>
        </div>
      </div>
    </>
  )
}
