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

/** 登入時 Discord 提供的名稱（不是伺服器暱稱） */
export function discordAccountName(session: Session | null): string | null {
  const m = session?.user.user_metadata as
    | { custom_claims?: { global_name?: string }; full_name?: string; name?: string }
    | undefined
  return m?.custom_claims?.global_name || m?.full_name || m?.name || null
}

export interface NameSync {
  ok: boolean
  /** 給本人看的結果說明 */
  message: string
  /** 查到不在夜城伺服器裡 */
  absent?: boolean
  /** 有寫入時，資料庫回傳的最新個人資料 */
  profile?: Profile
}

/** 把 discord-sync 的失敗轉成看得懂的原因 */
async function syncError(error: unknown): Promise<string> {
  const res = (error as { context?: unknown }).context
  if (!(res instanceof Response)) return '連不到同步程式 discord-sync，請稍後再試'
  if (res.status === 404 || res.status === 405) return 'Supabase 上的 discord-sync 還是舊版，請管理員重新部署'
  const body = (await res.json().catch(() => null)) as { error?: string } | null
  return `查不到伺服器暱稱：${body?.error ?? `錯誤 ${res.status}`}`
}

/**
 * 請夜城機器人查自己目前的伺服器暱稱與頭像（不需要重新登入），有變動就更新到平台。
 * 用 GET 呼叫 discord-sync，只查得到自己。失敗時不丟錯誤，原因放在 message，個人頁面會顯示。
 */
export async function refreshOwnMember(profile: Profile): Promise<NameSync> {
  try {
    const { data, error } = await supabase.functions.invoke('discord-sync', { method: 'GET' })
    if (error) return { ok: false, message: await syncError(error) }
    if (!data?.member)
      return { ok: false, absent: true, message: '在夜城伺服器找不到你登入用的 Discord 帳號，請確認登入的是同一個帳號，也請管理員確認伺服器 ID 與機器人設定' }
    const member = data.member as GuildMember
    const { name, avatar } = memberDisplay(data.guild_id as string, member)
    if (!name) return { ok: false, message: 'Discord 沒有回傳名稱' }
    const message = member.nick
      ? `伺服器暱稱是「${name}」`
      : `你在夜城伺服器沒有設定暱稱，所以顯示 Discord 名稱「${name}」`
    // 沒有變動就不寫入；每天至少寫一次，讓「上次同步」的日期是對的
    const syncedToday =
      !!profile.guild_synced_at && new Date(profile.guild_synced_at).toDateString() === new Date().toDateString()
    const same = profile.display_name === name.trim().slice(0, 64) && (!avatar || profile.avatar_hidden || profile.avatar_url === avatar)
    if (same && syncedToday) return { ok: true, message }
    const { data: saved, error: saveError } = await supabase.rpc('sync_guild_member', { p_name: name, p_avatar_url: avatar })
    if (saveError || !saved) return { ok: false, message: `${message}，但寫入失敗：${saveError?.message ?? '沒有回傳資料'}` }
    return { ok: true, message, profile: saved as Profile }
  } catch (e) {
    return { ok: false, message: `更新失敗：${(e as Error).message}` }
  }
}
