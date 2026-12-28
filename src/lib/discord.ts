import type { Session } from '@supabase/supabase-js'
import { supabase, type Profile } from './supabase'

const SYNC_KEY = 'nightcastle.guildSync'
const EVERY_MS = 6 * 60 * 60 * 1000

export interface GuildMember {
  nick: string | null
  avatar: string | null
  user?: { id: string; username: string; global_name: string | null; avatar: string | null }
}

export function memberDisplay(gid: string, m: GuildMember) {
  const uid = m.user?.id
  const name = m.nick ?? m.user?.global_name ?? m.user?.username ?? null
  const avatar =
    m.avatar && uid
      ? `https://cdn.discordapp.com/guilds/${gid}/users/${uid}/avatars/${m.avatar}.png?size=128`
      : m.user?.avatar && uid
        ? `https://cdn.discordapp.com/avatars/${uid}/${m.user.avatar}.png?size=128`
        : null
  return { name, avatar }
}

/**
 * 登入後用 Discord 的授權讀取自己在「夜城」伺服器的暱稱與頭像，更新到平台上。
 * 需要登入時多授權 guilds.members.read；沒設定伺服器 ID、沒加入伺服器或授權不足時直接略過。
 * 回傳 true 代表有更新。
 */
export async function syncGuildMember(session: Session | null, force = false): Promise<boolean> {
  const token = session?.provider_token
  if (!token) return false
  const last = Number(localStorage.getItem(SYNC_KEY) ?? 0)
  if (!force && Date.now() - last < EVERY_MS) return false

  const { data } = await supabase.from('app_settings').select('discord_guild_id').maybeSingle()
  const gid = (data as { discord_guild_id: string | null } | null)?.discord_guild_id
  if (!gid) return false

  try {
    const res = await fetch(`https://discord.com/api/v10/users/@me/guilds/${gid}/member`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    localStorage.setItem(SYNC_KEY, String(Date.now()))
    if (!res.ok) return false
    const { name, avatar } = memberDisplay(gid, (await res.json()) as GuildMember)
    if (!name) return false
    const { error } = await supabase.rpc('sync_guild_member', { p_name: name, p_avatar_url: avatar })
    return !error
  } catch {
    return false
  }
}

/**
 * 開啟頁面時請夜城機器人查自己目前的伺服器暱稱與頭像（不需要重新登入）。
 * 用 GET 呼叫 discord-sync，只查得到自己；函式還沒更新、機器人沒設定或不在伺服器裡時直接略過。
 * 回傳 true 代表平台上的資料有更新。
 */
export async function refreshOwnMember(profile: Profile): Promise<boolean> {
  try {
    const { data, error } = await supabase.functions.invoke('discord-sync', { method: 'GET' })
    if (error || !data?.member) return false
    const { name, avatar } = memberDisplay(data.guild_id as string, data.member as GuildMember)
    if (!name) return false
    // 沒有變動就不寫入；每天至少寫一次，讓「上次同步」的日期是對的
    const syncedToday =
      !!profile.guild_synced_at && new Date(profile.guild_synced_at).toDateString() === new Date().toDateString()
    const same = profile.display_name === name.trim().slice(0, 64) && (!avatar || profile.avatar_url === avatar)
    if (same && syncedToday) return false
    const { error: saveError } = await supabase.rpc('sync_guild_member', { p_name: name, p_avatar_url: avatar })
    return !saveError
  } catch {
    return false
  }
}
