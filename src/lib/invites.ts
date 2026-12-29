import { supabase, type Project } from './supabase'
import { eventWhen } from './projects'
import { eventUrl } from './registration'

/** 活動邀請名單（0081） */
export type InviteStatus = 'todo' | 'sent' | 'joined' | 'declined'
/** 從報名資料對出來的狀態 */
export type InviteReg = 'joined' | 'paying' | 'waitlist' | 'cancelled' | null

export interface Invite {
  id: string
  project_id: string
  name: string
  discord_id: string | null
  avatar_url: string | null
  status: InviteStatus
  sent_at: string | null
  sent_by: string | null
  todo_id: string | null
  reg: InviteReg
}

export const inviteGroups: { id: InviteStatus; label: string; tone: string }[] = [
  { id: 'todo', label: '未發送', tone: 'warn' },
  { id: 'sent', label: '已發送', tone: 'info' },
  { id: 'joined', label: '已報名', tone: 'pos' },
  { id: 'declined', label: '不參加', tone: 'muted' },
]

/** 正在報名流程裡（含待付款、候補）就不用再邀請 */
export const isRegistered = (reg: InviteReg | undefined) => reg === 'joined' || reg === 'paying' || reg === 'waitlist'

/** 有報名資料時以報名為準 */
export const groupOf = (i: Invite): InviteStatus => (isRegistered(i.reg) ? 'joined' : i.status)

export const regLabel: Record<NonNullable<InviteReg>, string> = {
  joined: '已報名',
  paying: '報名中，待付款',
  waitlist: '候補中',
  cancelled: '報名已取消',
}

export const needSql = (e: { code?: string; message: string }) =>
  e.code === 'PGRST202' || e.code === 'PGRST205' || e.code === '42703' || e.code === 'PGRST204'
    ? '請先在 Supabase 執行 0081_invites_engagement 的 SQL。'
    : e.message

export async function loadInvites(filter: { p_project?: string; p_todo?: string }) {
  const { data, error } = await supabase.rpc('invite_list', filter)
  if (error) throw new Error(needSql(error))
  return (data as Invite[]) ?? []
}

export async function addInvites(projectId: string, people: { name: string; discord_id?: string }[]) {
  const { data, error } = await supabase.rpc('add_invites', { p_project: projectId, p_people: people })
  if (error) throw new Error(needSql(error))
  return data as { added: number; skipped: number }
}

/** 只有狀態還是 from 時才會改；回傳 false 代表別人已經先改了 */
export async function setInviteStatus(id: string, from: InviteStatus, to: InviteStatus) {
  const { data, error } = await supabase.from('project_invites').update({ status: to }).eq('id', id).eq('status', from).select('id')
  if (error) throw new Error(needSql(error))
  return Boolean(data?.length)
}

export const addedText = (r: { added: number; skipped: number }) =>
  `已加入 ${r.added} 位${r.skipped ? `，${r.skipped} 位本來就在名單上` : ''}`

export const inviteTokens = ['{名字}', '{活動}', '{時間}', '{地點}', '{報名連結}']

export const defaultMessage = `嗨 {名字}！我們要辦「{活動}」，想邀請你一起來 🎉
時間：{時間}
地點：{地點}
報名：{報名連結}
有任何問題都可以直接問我！`

/** 把代號換成內容；沒有資料的代號，整行拿掉 */
export function inviteMessage(p: Project, name: string) {
  const values: Record<string, string> = {
    '{名字}': name,
    '{活動}': p.name,
    '{時間}': p.starts_on ? eventWhen(p) : '',
    '{地點}': p.location ?? '',
    '{報名連結}': p.reg_enabled && p.reg_slug ? eventUrl(p.reg_slug) : '',
  }
  return (p.invite_message?.trim() || defaultMessage)
    .split('\n')
    .filter((line) => !inviteTokens.some((t) => line.includes(t) && !values[t]))
    .map((line) => inviteTokens.reduce((s, t) => s.replaceAll(t, () => values[t]), line))
    .join('\n')
}

/** 名字清單：一行一位，也接受逗號、頓號分隔；只用空白隔開三個以上時，當成一串名字 */
export function splitNames(text: string) {
  const parts = text.trim().split(/\s*[\n,，、]\s*/)
  const names = parts.length === 1 && parts[0].split(/\s+/).length > 2 ? parts[0].split(/\s+/) : parts
  return [...new Set(names.map((s) => s.trim().replace(/^@/, '')).filter(Boolean))]
}
