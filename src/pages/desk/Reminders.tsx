import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus, Send, Trash2, TriangleAlert, Upload } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { callBot, clash, needDeskSql, parseOldReminders, schedules, toId, type BotChannel, type Reminder, type ReminderDraft, type Schedule } from '../../lib/discordBot'
import { shortDate } from '../../lib/date'
import { useUI } from '../../lib/ui'
import ChannelSelect from './ChannelSelect'

export default function Reminders() {
  const { toast, confirm } = useUI()
  const [list, setList] = useState<Reminder[] | null>(null)
  const [enabled, setEnabled] = useState(false)
  const [error, setError] = useState('')
  const [channels, setChannels] = useState<BotChannel[] | null>(null)
  const [channel, setChannel] = useState('')
  const [schedule, setSchedule] = useState<Schedule>('monthly')
  const [mention, setMention] = useState('')
  const [adult, setAdult] = useState(false)
  const [old, setOld] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const [{ data, error }, { data: s }] = await Promise.all([
      supabase
        .from('bot_reminders')
        .select('id, channel_id, channel_name, mention_id, mention_name, schedule, adult, active, last_sent_on, last_error')
        .order('created_at'),
      supabase.from('bot_settings').select('reminders_enabled').maybeSingle(),
    ])
    if (error) return setError(needDeskSql(error))
    setList(data as Reminder[])
    setEnabled(Boolean((s as { reminders_enabled: boolean } | null)?.reminders_enabled))
  }, [])
  useEffect(() => {
    void load()
    callBot<{ channels: BotChannel[] }>('channels').then(
      (r) => setChannels(r.channels),
      () => setChannels([]), // 讀不到清單時改成手動貼 ID
    )
  }, [load])

  const run = async (job: () => Promise<string>) => {
    setBusy(true)
    try {
      toast(await job())
    } catch (e) {
      toast((e as Error).message, 'error')
    }
    await load()
    setBusy(false)
  }

  /** 補上頻道與人的名稱再存；查不到名稱也照樣存 */
  const insert = async (rows: ReminderDraft[]) => {
    const users = [...new Set(rows.flatMap((r) => r.mention_id ?? []))]
    let names: Record<string, string> = {}
    for (let i = 0; i < users.length; i += 100)
      names = { ...names, ...(await callBot<{ names: Record<string, string> }>('names', { users: users.slice(i, i + 100) }).catch(() => ({ names: {} }))).names }
    const { error } = await supabase.from('bot_reminders').insert(
      rows.map((r) => ({
        ...r,
        channel_name: channels?.find((c) => c.id === r.channel_id)?.name ?? null,
        mention_name: r.mention_id ? (names[r.mention_id]?.slice(0, 100) ?? null) : null,
      })),
    )
    if (error) throw error
  }

  const add = () =>
    run(async () => {
      const channel_id = toId(channel)
      const mention_id = mention.trim() ? toId(mention) : null
      if (!channel_id) throw new Error('請選擇頻道')
      if (mention.trim() && !mention_id) throw new Error('標記對象要填 Discord ID')
      const hit = clash(list ?? [], channel_id, schedule)
      if (hit) throw new Error(hit.schedule === schedule ? '這個頻道已經有一樣的提醒' : '同一個頻道，「每週一」和「每月 15 號」只能選一個')
      await insert([{ channel_id, channel_name: null, mention_id, mention_name: null, schedule, adult, active: true }])
      setChannel('')
      setMention('')
      return '已加入提醒'
    })

  const importOld = () =>
    run(async () => {
      const { rows, skipped } = parseOldReminders(old, list ?? [])
      if (!rows.length) throw new Error(skipped ? '沒有新的可以匯入，都已經有了或無法辨識' : '名單是空的')
      await insert(rows)
      setOld('')
      return `已匯入 ${rows.length} 則${skipped ? `，略過 ${skipped} 則重複、衝突或無法辨識的` : ''}`
    })

  const toggleAll = async (on: boolean) => {
    if (on && !(await confirm({ title: '開始自動提醒？', body: '請先確認舊機器人的提醒已經關掉，不然大家會收到兩次。', okLabel: '已關掉，開始' }))) return
    await run(async () => {
      const { error } = await supabase.from('bot_settings').update({ reminders_enabled: on }).eq('id', true)
      if (error) throw error
      return on ? '已開啟自動提醒' : '已停止自動提醒'
    })
  }
  const setActive = (r: Reminder, active: boolean) =>
    run(async () => {
      const { error } = await supabase.from('bot_reminders').update({ active }).eq('id', r.id)
      if (error) throw error
      return active ? '已恢復' : '已暫停'
    })
  const remove = async (r: Reminder) => {
    if (await confirm({ title: '刪除這則提醒？', danger: true, okLabel: '刪除' }))
      await run(async () => {
        const { error } = await supabase.from('bot_reminders').delete().eq('id', r.id)
        if (error) throw error
        return '已刪除'
      })
  }

  if (error) return <div className="empty-state">{error}</div>
  if (!list) return <div className="skeleton" style={{ height: 320 }} />

  return (
    <>
      <label className="panel settings-row">
        <div className="settings-text">
          <strong>自動提醒</strong>
          <small className="muted">到了日期，晚上 8 點發到各頻道。每週一遇到 1 號或 15 號會跳過。</small>
        </div>
        <span className="switch">
          <input type="checkbox" aria-label="自動提醒" checked={enabled} disabled={busy} onChange={(e) => void toggleAll(e.target.checked)} />
          <span />
        </span>
      </label>

      <div className="panel settings-block">
        <h3>新增提醒</h3>
        <div className="desk-form">
          <label>
            頻道
            <ChannelSelect channels={channels} value={channel} onChange={setChannel} />
          </label>
          <label>
            時間
            <select value={schedule} onChange={(e) => setSchedule(e.target.value as Schedule)}>
              {Object.entries(schedules).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label>
            標記誰（選填，Discord ID）
            <input value={mention} onChange={(e) => setMention(e.target.value)} placeholder="留空就不標記" />
          </label>
        </div>
        <div className="desk-acts">
          <label className="row-left small-text">
            <input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} /> 18 禁樓層（用另一份文字）
          </label>
          <button disabled={busy || !channel} onClick={() => void add()}>
            <Plus size={15} /> 加入
          </button>
        </div>
        <details className="howto">
          <summary>從舊機器人匯入名單</summary>
          <p>打開 scheduledChannels.json，把全部內容貼到這裡。已經加過的會略過。</p>
          <textarea rows={5} value={old} onChange={(e) => setOld(e.target.value)} aria-label="scheduledChannels.json 的內容" placeholder='{ "Monday": [ … ] }' />
          <button className="ghost small" disabled={busy || !old.trim()} onClick={() => void importOld()}>
            <Upload size={14} /> 匯入
          </button>
        </details>
      </div>

      {list.length === 0 ? (
        <div className="empty-state">還沒有提醒</div>
      ) : (
        <ul className="desk-list">
          {list.map((r) => (
            <li key={r.id} className="panel desk-row">
              <div className="newcomer-text">
                <strong># {r.channel_name ?? r.channel_id}</strong>
                <small className="muted">
                  {schedules[r.schedule]}
                  {r.mention_id && `．標記 ${r.mention_name ?? r.mention_id}`}
                  {r.last_sent_on && !r.last_error && `．上次 ${shortDate(r.last_sent_on)}`}
                </small>
                {(r.adult || !r.active) && (
                  <div className="chips">
                    {r.adult && <span className="tag warn">18 禁</span>}
                    {!r.active && <span className="tag muted">已暫停</span>}
                  </div>
                )}
                {r.last_error && (
                  <p className="error small-text dc-status">
                    <TriangleAlert size={15} /> 上次沒送出去：{r.last_error}
                  </p>
                )}
              </div>
              <div className="newcomer-acts">
                <button
                  className="ghost small"
                  disabled={busy}
                  title="現在發一則測試到這個頻道，不會通知人"
                  onClick={() => void run(async () => (await callBot('test', { id: r.id }), '已送出測試訊息'))}
                >
                  <Send size={14} /> 測試
                </button>
                <button className="ghost small" disabled={busy} onClick={() => void setActive(r, !r.active)}>
                  {r.active ? '暫停' : '恢復'}
                </button>
                <button className="icon-btn" aria-label={`刪除 ${r.channel_name ?? r.channel_id} 的提醒`} title="刪除" disabled={busy} onClick={() => void remove(r)}>
                  <Trash2 size={15} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="muted small-text">
        提醒的文字在「
        <Link className="link" to="/desk?tab=settings">
          設定
        </Link>
        」修改。
      </p>
    </>
  )
}
