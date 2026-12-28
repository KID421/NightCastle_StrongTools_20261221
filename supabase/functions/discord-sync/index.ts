// 夜城工具人：從 Discord 同步活動與人數（資料表見 0035、0036、0061）
//
// 誰會呼叫：
//   - 資料庫排程每天一次，帶 x-sync-key
//   - 管理員在網站「通知設定」按「檢查連線」或「立即同步」，帶登入憑證
//   - 登入的人開啟網站時用 GET 呼叫，只回傳他自己在夜城伺服器的暱稱與頭像
// POST 每次都會檢查機器人狀態；同步開關打開時才匯入資料。
//
// 部署：Supabase Dashboard → Edge Functions → 新增 discord-sync，貼上這個檔案 → Deploy，
//       並關閉「Verify JWT」（排程不會帶登入憑證；身分由函式自己檢查）。
// 設定（Edge Function Secrets）：DISCORD_BOT_TOKEN＝機器人的 Token
//
// 只讀活動、頻道權限、人數，以及開啟網站的人自己的暱稱與頭像；不讀任何訊息，也不讀成員名單。
// 夜城街道上有佈告欄的頻道會更新連結、是否上鎖與年齡限制（0061）；其他頻道不會存下來。

// deno-lint-ignore no-explicit-any
type Any = any
const g = globalThis as Any
const env = (k: string): string | undefined => (g.Deno ? g.Deno.env.get(k) : g.process?.env?.[k]) ?? undefined

const API = 'https://discord.com/api/v10'
const CDN = 'https://cdn.discordapp.com'
const BUCKET = 'project-photos'
const VIEW_CHANNEL = 1n << 10n
const ADMINISTRATOR = 1n << 3n
const MESSAGE_CONTENT_FLAGS = (1n << 18n) | (1n << 19n)

function config() {
  return {
    token: (env('DISCORD_BOT_TOKEN') ?? '').trim().replace(/^Bot\s+/i, ''),
    siteUrl: env('SITE_URL') ?? 'https://kid421.github.io/NightCastle_StrongTools_20261221/',
    supabaseUrl: env('SUPABASE_URL') ?? '',
    serviceKey: env('SUPABASE_SERVICE_ROLE_KEY') ?? JSON.parse(env('SUPABASE_SECRET_KEYS') ?? '{}').default ?? '',
  }
}

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' } })

class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/* ---------- Supabase ---------- */

function serviceHeaders(): Record<string, string> {
  const { serviceKey } = config()
  return { apikey: serviceKey, ...(serviceKey.startsWith('eyJ') ? { Authorization: `Bearer ${serviceKey}` } : {}) }
}

async function db(path: string, init: RequestInit = {}) {
  const res = await fetch(`${config().supabaseUrl}/rest/v1/${path}`, {
    ...init,
    headers: { ...serviceHeaders(), 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  })
  const text = await res.text()
  if (res.status === 404 && text.includes('discord_')) throw new HttpError(400, '請先在 Supabase 執行 0035_discord_sync')
  if (!res.ok) throw new Error(`資料庫錯誤 ${res.status}: ${text}`)
  return text ? JSON.parse(text) : null
}
const rpc = (fn: string, args: Record<string, unknown>) => db(`rpc/${fn}`, { method: 'POST', body: JSON.stringify(args) })
const saveState = (patch: Record<string, unknown>) =>
  db('discord_state?id=eq.true', { method: 'PATCH', body: JSON.stringify(patch) })

async function removeFiles(paths: string[] | null) {
  if (!paths?.length) return
  await fetch(`${config().supabaseUrl}/storage/v1/object/${BUCKET}`, {
    method: 'DELETE',
    headers: { ...serviceHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ prefixes: paths }),
  }).catch(() => {})
}

/* ---------- Discord ---------- */

class DiscordError extends Error {
  status: number
  code: number
  constructor(status: number, code: number, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

async function discord(path: string): Promise<Any> {
  const { token, siteUrl } = config()
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${API}${path}`, {
      headers: { Authorization: `Bot ${token}`, 'User-Agent': `DiscordBot (${siteUrl}, 1.0)` },
    })
    const body: Any = await res.json().catch(() => null)
    if (res.ok) return body
    const wait = Number(body?.retry_after ?? 1)
    if (res.status === 429 && attempt < 2 && wait <= 5) {
      await new Promise((r) => setTimeout(r, wait * 1000 + 100))
      continue
    }
    throw new DiscordError(res.status, Number(body?.code ?? 0), `Discord 回應 ${res.status}${body?.message ? `：${body.message}` : ''}`)
  }
}

/** @everyone 看不到的頻道：內容不自動公開到官網 */
export function isPrivate(channel: Any, everyone: Any): boolean {
  const base = BigInt(everyone?.permissions ?? '0')
  if (base & ADMINISTRATOR) return false
  let allowed = (base & VIEW_CHANNEL) !== 0n
  const o = (channel?.permission_overwrites ?? []).find((x: Any) => x.id === everyone?.id)
  if (o && BigInt(o.deny) & VIEW_CHANNEL) allowed = false
  if (o && BigInt(o.allow) & VIEW_CHANNEL) allowed = true
  return !allowed
}

/* ---------- 同步 ---------- */

export function mapEvent(e: Any, guildId: string, channels: Map<string, Any>, everyone: Any) {
  const kind = e.entity_type === 1 ? 'stage' : e.entity_type === 2 ? 'voice' : 'external'
  const channel = e.channel_id ? channels.get(e.channel_id) : null
  return {
    id: e.id,
    name: e.name,
    description: e.description || null,
    starts_at: e.scheduled_start_time,
    ends_at: e.scheduled_end_time ?? null,
    status: e.status === 2 ? 'active' : 'scheduled',
    kind,
    location: kind === 'external' ? (e.entity_metadata?.location ?? null) : (channel?.name ?? null),
    cover: e.image ? `${CDN}/guild-events/${e.id}/${e.image}.png?size=1024` : null,
    url: `https://discord.com/events/${guildId}/${e.id}`,
    interested: e.user_count ?? 0,
    recurring: Boolean(e.recurrence_rule),
    // 查不到頻道時當作非公開
    private: kind !== 'external' && (!channel || isPrivate(channel, everyone)),
  }
}

/** 清掉 0.30.0 匯入過的公告與圖片（之後的版本不再讀取訊息） */
async function removeImportedPosts() {
  const rows: Any[] = await db('discord_posts?select=message_id&limit=200')
  for (const r of rows) await removeFiles(await rpc('discord_remove_post', { p_message: r.message_id }))
}

/** 用登入憑證向 Supabase 確認是誰 */
async function currentUser(req: Request): Promise<Any> {
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!token) throw new HttpError(401, '請先登入')
  const res = await fetch(`${config().supabaseUrl}/auth/v1/user`, {
    headers: { apikey: config().serviceKey, Authorization: `Bearer ${token}` },
  })
  const user = res.ok ? await res.json() : null
  if (!user?.id) throw new HttpError(401, '登入已過期，請重新登入')
  return user
}

/**
 * 呼叫的人自己在夜城伺服器的暱稱與頭像；不在伺服器裡或還沒設定時回傳 null。
 * Discord ID 取自登入時的 Discord 身分（使用者改不了），不接受指定別人。
 */
async function ownMember(req: Request) {
  const user = await currentUser(req)
  const identity = (user.identities ?? []).find((i: Any) => i.provider === 'discord')
  const discordId = String(identity?.identity_data?.provider_id ?? identity?.identity_data?.sub ?? '')
  const [settings] = await db('app_settings?select=discord_guild_id')
  const guildId = settings?.discord_guild_id
  if (!config().token || !guildId || !/^\d+$/.test(discordId)) return { member: null }
  try {
    const m = await discord(`/guilds/${guildId}/members/${discordId}`)
    const { id, username, global_name, avatar } = m.user
    return { guild_id: guildId, member: { nick: m.nick ?? null, avatar: m.avatar ?? null, user: { id, username, global_name, avatar } } }
  } catch (e) {
    if (e instanceof DiscordError && e.status === 404) return { member: null }
    throw e
  }
}

/** 確認呼叫的人：排程（通行碼）或管理員 */
async function authorize(req: Request, syncKey: string): Promise<'cron' | 'admin'> {
  const key = req.headers.get('x-sync-key')
  if (key) {
    if (key !== syncKey) throw new HttpError(401, '通行碼不正確')
    return 'cron'
  }
  const user = await currentUser(req)
  const rows = await db(`profiles?id=eq.${user.id}&select=role`)
  if (rows?.[0]?.role !== 'admin') throw new HttpError(403, '只有管理員可以操作')
  return 'admin'
}

async function sync() {
  const { token, supabaseUrl } = config()
  const warnings: string[] = []
  let events = 0
  await saveState({ last_run_at: new Date().toISOString(), function_url: `${supabaseUrl}/functions/v1/discord-sync` })
  if (!token) throw new HttpError(400, '還沒設定 DISCORD_BOT_TOKEN，請到 Supabase 的 Edge Functions → Secrets 新增')

  let app: Any
  try {
    app = await discord('/applications/@me')
  } catch (e) {
    if (e instanceof DiscordError && e.status === 401) throw new HttpError(400, '機器人 Token 不正確，請到 Discord 重設 Token 再更新 Secrets')
    throw e
  }
  const canRead = (BigInt(app.flags_new ?? app.flags ?? 0) & MESSAGE_CONTENT_FLAGS) !== 0n
  if (canRead) warnings.push('Message Content Intent 目前是開啟的。同步用不到，建議到 Developer Portal 的 Bot 頁關閉')
  await saveState({ app_id: app.id, bot_name: app.name, can_read_messages: canRead })

  const [settings] = await db('discord_sync?select=*')
  const [appSettings] = await db('app_settings?select=discord_guild_id')
  const guildId = appSettings?.discord_guild_id
  if (!guildId) throw new HttpError(400, '還沒填夜城伺服器 ID，請先在「夜城 Discord 伺服器」儲存')

  let guild: Any
  try {
    guild = await discord(`/guilds/${guildId}?with_counts=true`)
  } catch (e) {
    if (e instanceof DiscordError && (e.status === 403 || e.status === 404))
      throw new HttpError(400, '機器人還沒加入夜城伺服器，請按「邀請機器人」')
    throw e
  }
  const everyone = (guild.roles ?? []).find((r: Any) => r.id === guildId) ?? { id: guildId, permissions: '0' }
  const all: Any[] = await discord(`/guilds/${guildId}/channels`)
  const channels = new Map(all.map((c) => [c.id, c]))
  const members = guild.approximate_member_count ?? null
  const online = guild.approximate_presence_count ?? null
  await saveState({ guild_id: guildId, guild_name: guild.name })

  if (settings?.enabled) {
    if (members !== null && online !== null) await rpc('discord_apply_counts', { p_members: members, p_online: online })
    const list: Any[] = await discord(`/guilds/${guildId}/scheduled-events?with_user_count=true`)
    events = list.length
    await rpc('discord_apply_events', { p: list.map((e) => mapEvent(e, guildId, channels, everyone)) })
    // 分類（type 4）不是頻道。還沒執行 0061 時只提醒，不影響活動與人數
    const spots = all.filter((c) => c.type !== 4).map((c) => ({ id: c.id, name: c.name, private: isPrivate(c, everyone), nsfw: Boolean(c.nsfw) }))
    await rpc('discord_apply_spots', { p: spots }).catch((e) => {
      console.error(e)
      warnings.push('夜城街道的佈告欄沒有更新連結，請確認已執行 0061_street_spots')
    })
  }
  await saveState({ last_ok_at: new Date().toISOString(), error: null, warnings })
  return { ok: true, enabled: Boolean(settings?.enabled), events, warnings }
}

export async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method === 'GET') {
    try {
      return json(await ownMember(req))
    } catch (e) {
      console.error(e)
      return json({ error: (e as Error).message }, e instanceof HttpError ? e.status : 502)
    }
  }
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  let allowed = false
  try {
    const [state] = await db('discord_state?select=sync_key')
    if (!state) throw new HttpError(400, '請先在 Supabase 執行 0035_discord_sync')
    await authorize(req, state.sync_key)
    allowed = true
    await removeImportedPosts()
    return json(await sync())
  } catch (e) {
    console.error(e)
    const message = (e as Error).message
    if (allowed) await saveState({ error: message.slice(0, 500) }).catch(() => {})
    return json({ error: message }, e instanceof HttpError ? e.status : 500)
  }
}

if (g.Deno?.serve) g.Deno.serve(handler)
