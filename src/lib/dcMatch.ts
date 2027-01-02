import { callDiscordSync } from './discordSync'
import { supabase, type Profile } from './supabase'

/** 名字 → 夜城 Discord 帳號（discord-sync 的 match） */
export interface DcPerson {
  id: string
  /** 伺服器暱稱，沒有就是顯示名稱 */
  name: string
  username: string | null
  global_name: string | null
  avatar_url: string | null
}

/** 一次查幾個名字；太多會超過 Edge Function 的時間 */
const BATCH = 10

/** 比對用：不分大小寫與全半形，去掉表情符號和標點 */
const plain = (s: string | null | undefined) => (s ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

/** 0 完全一樣、1 其中一段一樣（例如「貓貓｜企劃」）、2 開頭一樣、3 只有包含 */
export function closeness(word: string, p: DcPerson): number | null {
  const w = plain(word)
  const names = [p.name, p.global_name, p.username]
  if (!w) return names.some((n) => n?.trim() === word.trim()) ? 0 : null
  if (names.some((n) => plain(n) === w)) return 0
  if (names.some((n) => (n ?? '').split(/[^\p{L}\p{N}]+/u).some((part) => plain(part) === w))) return 1
  if (names.some((n) => plain(n).startsWith(w))) return 2
  return names.some((n) => plain(n).includes(w)) ? 3 : null
}

/** 合併來源、去掉重複，像的排前面 */
export function rank(word: string, people: DcPerson[]) {
  const seen = new Map<string, { person: DcPerson; near: number }>()
  for (const person of people) {
    const near = closeness(word, person)
    if (near !== null && !seen.has(person.id)) seen.set(person.id, { person, near })
  }
  return [...seen.values()].sort((a, b) => a.near - b.near)
}

/** 平台上已經有的名字：Discord 只能從名字開頭找，這裡補上中間有這個字的人。排行只有管理員讀得到，讀不到就略過 */
export async function knownPeople(members: Profile[]): Promise<DcPerson[]> {
  const list: DcPerson[] = members
    .filter((m) => m.discord_id && m.display_name)
    .map((m) => ({ id: m.discord_id!, name: m.display_name!, username: null, global_name: null, avatar_url: m.avatar_url }))
  const { data } = await supabase.rpc('engagement_ranking', { p_project: null })
  const active = (data as { people?: { discord_id: string; name: string; avatar_url: string | null }[] } | null)?.people ?? []
  return [...list, ...active.map((p) => ({ id: p.discord_id, name: p.name, username: null, global_name: null, avatar_url: p.avatar_url }))]
}

/** 每查完一批就回報一次。這裡的頭像直接來自 Discord，管理員換成預設圖的人要另外拿掉 */
export async function findPeople(names: string[], members: Profile[], onBatch: (found: Map<string, DcPerson[]>) => void, stopped: () => boolean) {
  const hidden = new Set(members.filter((m) => m.avatar_hidden).map((m) => m.discord_id))
  for (let i = 0; i < names.length && !stopped(); i += BATCH) {
    const part = names.slice(i, i + BATCH)
    const { matches } = await callDiscordSync<{ matches?: DcPerson[][] }>('match', { names: part })
    if (!matches) throw new Error('請用新版程式重新部署 discord-sync Edge Function，才能用名字找 DC 帳號')
    onBatch(new Map(part.map((n, j) => [n, (matches[j] ?? []).map((p) => (hidden.has(p.id) ? { ...p, avatar_url: null } : p))])))
  }
}
