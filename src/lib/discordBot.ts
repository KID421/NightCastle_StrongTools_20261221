import { supabase, supabaseAnonKey, supabaseUrl } from './supabase'

/**
 * 邀請機器人時要的權限：管理頻道、檢視頻道、發送訊息、嵌入連結、管理討論串、建立私人討論串、在討論串中傳送訊息。
 * 重新邀請會蓋掉原本的權限，所以全站的邀請連結都用這一個；要和 discord-bot 的 NEEDED 一致。
 */
export const BOT_PERMISSIONS = [4n, 10n, 11n, 14n, 34n, 36n, 38n].reduce((sum, bit) => sum | (1n << bit), 0n).toString()

export const botInvite = (appId: string) =>
  `https://discord.com/oauth2/authorize?client_id=${appId}&scope=bot&permissions=${BOT_PERMISSIONS}`

type Task = 'connect' | 'channels' | 'names' | 'panel' | 'test' | 'review' | 'build' | 'close'

/** 呼叫 discord-bot Edge Function（Discord 服務台，0097） */
export async function callBot<T>(task: Task, extra: Record<string, unknown> = {}): Promise<T> {
  const { data: s } = await supabase.auth.getSession()
  let res: Response
  try {
    res = await fetch(`${supabaseUrl}/functions/v1/discord-bot`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${s.session?.access_token ?? ''}`,
      },
      body: JSON.stringify({ task, ...extra }),
    })
  } catch {
    throw new Error('連不到機器人程式，請確認已部署 discord-bot Edge Function，並關閉 Verify JWT')
  }
  const data = await res.json().catch(() => ({}))
  if (res.status === 404 && !data.error) throw new Error('找不到機器人程式，請先部署 discord-bot Edge Function')
  if (!res.ok) throw new Error(data.error ?? `機器人程式錯誤（${res.status}）`)
  return data as T
}

export const needDeskSql = (e: { code?: string; message: string }) =>
  e.code === 'PGRST205' || e.code === 'PGRST202' || e.code === '42P01' ? '請先在 Supabase 執行 0097_discord_desk 的 SQL。' : e.message

export type SuggestionStatus = 'new' | 'doing' | 'done' | 'declined'
export interface Suggestion {
  id: string
  discord_id: string
  name: string
  title: string
  content: string
  status: SuggestionStatus
  note: string | null
  todo_id: string | null
  post_error: string | null
  created_at: string
}

export type ApplicationStatus = 'open' | 'approved' | 'declined' | 'closed'
export interface Application {
  id: string
  discord_id: string
  name: string
  floor: string
  channels: string
  purpose: string
  options: string[]
  managers: { id: string; name: string }[]
  status: ApplicationStatus
  note: string | null
  thread_id: string | null
  thread_closed: boolean
  reviewed_by: string | null
  created_at: string
  floor_ids: { category?: string; text?: string; voice?: string }
  floor_done: boolean
}

export interface FloorDraft {
  category: string
  text: string
  voice: string
  adult: boolean
  hidden: boolean
}

/** 從申請單猜出要建的名稱，夥伴確認後才會建立 */
export function floorDraft(a: Pick<Application, 'floor' | 'channels' | 'options'>): FloorDraft {
  const lines = a.channels.split('\n').map((l) => l.trim()).filter(Boolean)
  const pick = (kind: string) => {
    const line = lines.find((l) => new RegExp(`^${kind}[^:：]*[:：]`).test(l))
    const name = line?.replace(/^[^:：]*[:：]/, '').trim() ?? ''
    return /^(無|沒有|不用|不需要|否|no|none|x|-)$/i.test(name) ? '' : name.slice(0, 100)
  }
  const plain = lines.find((l) => !/[:：]/.test(l)) ?? ''
  return { category: a.floor, text: pick('文字') || plain.slice(0, 100), voice: pick('語音'), adult: a.options.includes('adult'), hidden: false }
}

/** 和 discord-bot 的 residentOptions 對應 */
export const applicationOptions: Record<string, string> = {
  adult: '18 禁 🔞',
  monthly: '提醒：每月 1 號',
  half_monthly: '提醒：每月 15 號',
  monday: '提醒：每週一',
  second_sat: '提醒：每月第二個週六',
}

export type Schedule = 'monday' | 'monthly' | 'half_monthly' | 'second_sat'
export const schedules: Record<Schedule, string> = {
  monday: '每週一',
  monthly: '每月 1 號',
  half_monthly: '每月 15 號',
  second_sat: '每月第二個週六',
}

export interface Reminder {
  id: string
  channel_id: string
  channel_name: string | null
  mention_id: string | null
  mention_name: string | null
  schedule: Schedule
  adult: boolean
  active: boolean
  last_sent_on: string | null
  last_error: string | null
}
export type ReminderDraft = Pick<Reminder, 'channel_id' | 'channel_name' | 'mention_id' | 'mention_name' | 'schedule' | 'adult' | 'active'>

export interface BotChannel {
  id: string
  name: string
  parent: string | null
}

/** 可以貼 ID、<@ID>、<#ID> 或頻道連結；都不是就回傳 null */
export const toId = (s: string) => s.trim().match(/(\d{15,25})\D*$/)?.[1] ?? null

const exclusive = (s: Schedule) => s === 'monday' || s === 'half_monthly'
/** 這個頻道已經有一樣的提醒，或「每週一」和「每月 15 號」撞在一起 */
export const clash = (list: Pick<Reminder, 'channel_id' | 'schedule'>[], channel: string, schedule: Schedule) =>
  list.find((r) => r.channel_id === channel && (r.schedule === schedule || (exclusive(r.schedule) && exclusive(schedule))))

const oldGroups: Record<string, Schedule> = {
  Monday: 'monday',
  monthly_reminders: 'monthly',
  half_monthly: 'half_monthly',
  '2ndSat': 'second_sat',
}

/** 讀舊機器人的 scheduledChannels.json。已經有的、互相衝突的會略過 */
export function parseOldReminders(text: string, existing: Pick<Reminder, 'channel_id' | 'schedule'>[]) {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('格式不對，請貼上 scheduledChannels.json 的完整內容')
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('這不是提醒名單的格式')
  const rows: ReminderDraft[] = []
  let skipped = 0
  // 每週一先放，和舊機器人一樣：同時設定時以每週一為準
  const groups = Object.entries(data as Record<string, unknown>).sort(([a], [b]) => Number(b.endsWith('Monday')) - Number(a.endsWith('Monday')))
  for (const [group, items] of groups) {
    const adult = group.startsWith('18')
    const schedule = oldGroups[adult ? group.slice(2) : group]
    if (!Array.isArray(items)) continue
    for (const item of items as (string | { channelId?: unknown; mentionUserId?: unknown } | null)[]) {
      const channel = typeof item === 'string' ? item : item?.channelId
      const mention = typeof item === 'string' ? null : item?.mentionUserId
      if (!schedule || typeof channel !== 'string' || !/^\d{15,25}$/.test(channel) || clash([...existing, ...rows], channel, schedule)) {
        skipped++
        continue
      }
      rows.push({
        channel_id: channel,
        channel_name: null,
        mention_id: typeof mention === 'string' && /^\d{15,25}$/.test(mention) ? mention : null,
        mention_name: null,
        schedule,
        adult,
        active: true,
      })
    }
  }
  return { rows, skipped }
}
