// 夜城工具人：從 Discord 同步活動與人數、統計發言次數、檢查新成員（資料表見 0035、0036、0061、0081、0095）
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
//   - 管理員在「活躍成員」按「更新排行」，POST 的內容是 {"task":"activity"}，只統計發言次數
//   - 夥伴在邀請名單按「找 DC 帳號」，POST {"task":"match","names":[...]}，用名字開頭找夜城的成員，結果只回傳、不保存
//   - 管理員在「可疑新成員」按「立即檢查」，POST {"task":"newcomers"}，只檢查新成員
// 新成員檢查（0095）需要 Server Members Intent；成員清單只在記憶體裡比對，只保存符合線索的人，不看發言，也不會踢人。
// 讀活動、頻道權限、人數，以及開啟網站的人自己的暱稱與頭像。
// 發言統計（0081）只數公開頻道裡誰在哪一天發了幾則，不存內容也不存頻道；機器人沒有 Message Content Intent，
// Discord 給的訊息內容本來就是空白，如果有人把它打開，統計會停止。名稱只查排行前面的人。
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
const GUILD_MEMBERS_FLAGS = (1n << 14n) | (1n << 15n)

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

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

class DiscordError extends Error {
  status: number
  code: number
  constructor(status: number, code: number, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

/** patient：讀大量訊息時用，照 Discord 給的剩餘次數放慢，被限速就多等幾次 */
async function discord(path: string, patient = false): Promise<Any> {
  const { token, siteUrl } = config()
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${API}${path}`, {
      headers: { Authorization: `Bot ${token}`, 'User-Agent': `DiscordBot (${siteUrl}, 1.0)` },
    })
    const body: Any = await res.json().catch(() => null)
    if (res.ok) {
      if (patient && res.headers.get('x-ratelimit-remaining') === '0')
        await sleep(Math.min(Number(res.headers.get('x-ratelimit-reset-after') ?? 1), 5) * 1000)
      return body
    }
    const wait = Number(body?.retry_after ?? 1)
    if (res.status === 429 && attempt < (patient ? 5 : 2) && wait <= (patient ? 15 : 5)) {
      await sleep(wait * 1000 + 100)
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

/** 確認呼叫的人：排程（通行碼）或管理員；staff 為 true 時夥伴也可以 */
async function authorize(req: Request, syncKey: string, staff = false): Promise<'cron' | 'admin'> {
  const key = req.headers.get('x-sync-key')
  if (key) {
    if (key !== syncKey) throw new HttpError(401, '通行碼不正確')
    return 'cron'
  }
  const user = await currentUser(req)
  const rows = await db(`profiles?id=eq.${user.id}&select=role`)
  const role = rows?.[0]?.role
  if (role !== 'admin' && !(staff && role === 'member')) throw new HttpError(403, staff ? '只有夥伴可以操作' : '只有管理員可以操作')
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

/* ---------- 用名字找成員（邀請名單） ---------- */

/** 每個名字找出使用者名稱或暱稱以它開頭的成員；不需要 Privileged Intent */
async function matchNames(input: unknown) {
  if (!Array.isArray(input) || input.length > 10) throw new HttpError(400, '一次最多找 10 個名字')
  if (!config().token) throw new HttpError(400, '還沒設定 DISCORD_BOT_TOKEN')
  const [settings] = await db('app_settings?select=discord_guild_id')
  const guildId = settings?.discord_guild_id
  if (!guildId) throw new HttpError(400, '還沒填夜城伺服器 ID，請先到「通知設定」填寫')
  const out: Any[][] = []
  for (const raw of input) {
    const query = String(raw).trim().slice(0, 32)
    const found: Any[] = query ? await discord(`/guilds/${guildId}/members/search?limit=100&query=${encodeURIComponent(query)}`, true) : []
    out.push(
      found
        .filter((m) => !m.user.bot)
        .map((m) => ({
          id: m.user.id,
          name: m.nick ?? m.user.global_name ?? m.user.username,
          username: m.user.username,
          global_name: m.user.global_name ?? null,
          avatar_url: m.avatar
            ? `${CDN}/guilds/${guildId}/users/${m.user.id}/avatars/${m.avatar}.png?size=128`
            : m.user.avatar
              ? `${CDN}/avatars/${m.user.id}/${m.user.avatar}.png?size=128`
              : null,
        })),
    )
  }
  return out
}

/* ---------- 發言次數（0081） ---------- */

const DAY = 86400_000
const DISCORD_EPOCH = 1420070400000n
/** 可以發言的頻道：文字、語音、公告、舞台；討論串：公告討論串、公開討論串 */
const TALK_TYPES = new Set([0, 2, 5, 13])
const THREAD_TYPES = new Set([10, 11])
const newer = (a: string, b: string) => BigInt(a) > BigInt(b)

/** 哪些頻道要數：所有人都看得到、不是限制級的，以及它們底下還沒封存的討論串 */
export function countable(channels: Any[], threads: Any[], everyone: Any) {
  const open = new Map(channels.filter((c) => !c.nsfw && !isPrivate(c, everyone)).map((c) => [c.id, c]))
  const talk = channels.filter((c) => TALK_TYPES.has(c.type))
  const list = talk.filter((c) => open.has(c.id))
  return {
    list: [...list, ...threads.filter((t) => THREAD_TYPES.has(t.type) && open.has(t.parent_id))],
    channels: list.length,
    skipped: talk.length - list.length,
  }
}

/** 一批訊息 → 每人每天幾則；機器人、Webhook、系統訊息不算 */
export function tally(messages: Any[]) {
  const n = new Map<string, number>()
  for (const m of messages) {
    if (m.author?.bot || m.author?.system || m.webhook_id || (m.type !== 0 && m.type !== 19)) continue
    const day = new Date(Date.parse(m.timestamp) + 8 * 3600_000).toISOString().slice(0, 10)
    const key = `${m.author.id} ${day}`
    n.set(key, (n.get(key) ?? 0) + 1)
  }
  return [...n].map(([k, count]) => ({ id: k.split(' ')[0], day: k.split(' ')[1], n: count }))
}

/** 同時處理幾件事，時間到就不再開始新的 */
async function pool<T>(items: T[], size: number, until: number, run: (x: T) => Promise<void>) {
  const queue = [...items]
  await Promise.all(
    Array.from({ length: size }, async () => {
      while (queue.length && Date.now() < until) await run(queue.shift()!)
    }),
  )
}

/** 從上次數到的地方接著數，時間到就停，下次再接。第一次從 30 天前開始 */
async function activity(budgetMs: number) {
  const until = Date.now() + budgetMs
  const save = (patch: Record<string, unknown>) =>
    db('discord_activity_state?id=eq.true', { method: 'PATCH', body: JSON.stringify({ run_at: new Date().toISOString(), ...patch }) })
  let settings: Any
  try {
    ;[settings] = await db('discord_sync?select=activity_enabled')
  } catch {
    throw new HttpError(400, '請先在 Supabase 執行 0081_invites_engagement')
  }
  if (!settings?.activity_enabled) return { enabled: false, done: true, remaining: 0 }
  try {
    if (!config().token) throw new HttpError(400, '還沒設定 DISCORD_BOT_TOKEN')
    const app = await discord('/applications/@me')
    if ((BigInt(app.flags_new ?? app.flags ?? 0) & MESSAGE_CONTENT_FLAGS) !== 0n)
      throw new HttpError(400, 'Message Content Intent 是開啟的，為了不讀到訊息內容，統計先停止。請到 Developer Portal 的 Bot 頁關閉再試')
    const [appSettings] = await db('app_settings?select=discord_guild_id')
    const guildId = appSettings?.discord_guild_id
    if (!guildId) throw new HttpError(400, '還沒填夜城伺服器 ID，請先到「通知設定」填寫')

    const guild = await discord(`/guilds/${guildId}`)
    const everyone = (guild.roles ?? []).find((r: Any) => r.id === guildId) ?? { id: guildId, permissions: '0' }
    const channels: Any[] = await discord(`/guilds/${guildId}/channels`)
    const { threads } = await discord(`/guilds/${guildId}/threads/active`)
    const scope = countable(channels, threads ?? [], everyone)
    const saved: Any[] = await db('discord_activity_channels?select=channel_id,last_id')
    const cursors = new Map(saved.map((c) => [c.channel_id, c.last_id as string]))
    // 台灣時間 29 天前的零點，剛好是排行計算的 30 天
    const firstDay = Math.floor((Date.now() + 8 * 3600_000) / DAY) * DAY - 8 * 3600_000 - 29 * DAY
    const oldest = String((BigInt(firstDay) - DISCORD_EPOCH) << 22n)

    let remaining = 0
    let blocked = 0
    let read = 0
    const work = scope.list.filter((c) => {
      const from = cursors.get(c.id) ?? '0'
      return c.last_message_id && newer(c.last_message_id, newer(from, oldest) ? from : oldest)
    })
    remaining = work.length
    await pool(work, 4, until, async (c) => {
      let from: string | null = cursors.get(c.id) ?? null
      while (Date.now() < until) {
        const after = from && newer(from, oldest) ? from : oldest
        let batch: Any[]
        try {
          batch = await discord(`/channels/${c.id}/messages?limit=100&after=${after}`, true)
        } catch (e) {
          // 機器人看不到，或統計途中頻道被刪掉
          if (e instanceof DiscordError && (e.status === 403 || e.status === 404)) {
            blocked++
            remaining--
            return
          }
          throw e
        }
        if (batch.length) {
          read += batch.length
          const to = batch.reduce((x, m) => (newer(m.id, x) ? m.id : x), after)
          // 另一次統計剛好也在數這個頻道：交給那一次
          if (!(await rpc('discord_activity_commit', { p_channel: c.id, p_from: from, p_to: to, p_counts: tally(batch) }))) return
          from = to
        }
        if (batch.length < 100) {
          remaining--
          return
        }
      }
    })
    if (work.length && !read && !saved.length)
      throw new HttpError(400, '機器人讀不到訊息紀錄，請在 Discord 給機器人「檢視頻道」和「讀取訊息歷史」權限')

    // 名稱最後才查：次數還沒數完時，排名還會變
    let unnamed: string[] = []
    if (!remaining) {
      unnamed = await rpc('discord_activity_unnamed', {})
      const total = unnamed.length
      let named = 0
      await pool(unnamed, 3, until, async (id) => {
        try {
          const m = await discord(`/guilds/${guildId}/members/${id}`, true)
          const avatar = m.avatar
            ? `${CDN}/guilds/${guildId}/users/${id}/avatars/${m.avatar}.png?size=128`
            : m.user.avatar
              ? `${CDN}/avatars/${id}/${m.user.avatar}.png?size=128`
              : null
          await rpc('discord_activity_name', { p_id: id, p_name: m.nick ?? m.user.global_name ?? m.user.username, p_avatar: avatar, p_left: false })
        } catch (e) {
          if (!(e instanceof DiscordError && e.status === 404)) throw e
          await rpc('discord_activity_name', { p_id: id, p_name: null, p_avatar: null, p_left: true })
        }
        named++
      })
      unnamed = unnamed.slice(0, total - named)
    }
    const done = !remaining && !unnamed.length
    await save({ done, remaining, channels: scope.channels, skipped: scope.skipped + blocked, error: null })
    return { enabled: true, done, remaining }
  } catch (e) {
    await save({ error: (e as Error).message.slice(0, 500) }).catch(() => {})
    throw e
  }
}

/* ---------- 可疑新成員（0095） ---------- */

const WATCH_DAYS = 30
const accountTime = (id: string) => Number((BigInt(id) >> 22n) + DISCORD_EPOCH)

/** 名字去掉數字、符號後剩下的部分，太短就不比 */
function nameKey(name: string | null | undefined): string | null {
  const key = (name ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}]/gu, '')
  return [...key].length >= (/\p{Script=Han}/u.test(key) ? 3 : 5) ? key : null
}

/**
 * 從完整成員清單找出最近 30 天加入、值得看一下的人。線索都是 Discord 上看得到的事實：
 *   young 加入時帳號建立不到 30 天（n＝天數）、noavatar 沒有頭像、burst 10 分鐘內至少 5 人一起加入（n＝人數）、
 *   similar 名字和其他新成員幾乎一樣（n＝其他幾位）、norole 加入滿 3 天還沒有身分組（n＝天數）
 * 帳號不到 7 天單獨就列出，其他要符合兩項以上。
 */
export function findNewcomers(members: Any[], guildId: string, now = Date.now()) {
  const humans = members.filter((m) => m.user && !m.user.bot && m.joined_at)
  // 大部分的人本來就沒有身分組時，這項沒有意義
  const rolesMatter = humans.filter((m) => m.roles?.length).length > humans.length / 2
  const fresh = humans
    .map((m) => ({ m, joined: Date.parse(m.joined_at) }))
    .filter((x) => x.joined > now - WATCH_DAYS * DAY)
    .sort((a, b) => a.joined - b.joined)

  const burst = fresh.map(() => 0)
  for (let from = 0, to = 0; from < fresh.length; from++) {
    while (to < fresh.length && fresh[to].joined - fresh[from].joined <= 10 * 60_000) to++
    if (to - from >= 5) for (let i = from; i < to; i++) burst[i] = Math.max(burst[i], to - from)
  }

  const byName = new Map<string, Set<string>>()
  const keysOf = (m: Any) =>
    [...new Set([m.nick, m.user.global_name, m.user.username].map(nameKey))].filter((k): k is string => k !== null)
  for (const { m } of fresh) for (const k of keysOf(m)) byName.set(k, (byName.get(k) ?? new Set()).add(m.user.id))

  const people = fresh.flatMap(({ m, joined }, i) => {
    const created = accountTime(m.user.id)
    const age = Math.max(0, Math.floor((joined - created) / DAY))
    const stayed = Math.floor((now - joined) / DAY)
    const similar = new Set(keysOf(m).flatMap((k) => [...byName.get(k)!])).size - 1
    const reasons: { k: string; n?: number }[] = []
    if (age < 30) reasons.push({ k: 'young', n: age })
    if (!m.user.avatar && !m.avatar) reasons.push({ k: 'noavatar' })
    if (burst[i]) reasons.push({ k: 'burst', n: burst[i] })
    if (similar > 0) reasons.push({ k: 'similar', n: similar })
    if (rolesMatter && !m.roles?.length && stayed >= 3) reasons.push({ k: 'norole', n: stayed })
    if (age >= 7 && reasons.length < 2) return []
    return [
      {
        id: m.user.id as string,
        name: m.nick ?? m.user.global_name ?? m.user.username,
        username: m.user.username,
        avatar_url: m.avatar
          ? `${CDN}/guilds/${guildId}/users/${m.user.id}/avatars/${m.avatar}.png?size=128`
          : m.user.avatar
            ? `${CDN}/avatars/${m.user.id}/${m.user.avatar}.png?size=128`
            : null,
        created_on: new Date(created).toISOString(),
        joined_at: m.joined_at,
        reasons,
      },
    ]
  })
  return { people, checked: fresh.length }
}

/** 讀成員清單、找出可疑的新成員並存起來。清單沒讀完整就不更新，避免誤以為有人離開 */
async function newcomers(budgetMs: number) {
  const until = Date.now() + budgetMs
  let settings: Any
  try {
    ;[settings] = await db('discord_sync?select=newcomers_enabled')
  } catch {
    throw new HttpError(400, '請先在 Supabase 執行 0095_newcomers')
  }
  if (!settings?.newcomers_enabled) return { enabled: false, found: 0, added: 0 }
  try {
    if (!config().token) throw new HttpError(400, '還沒設定 DISCORD_BOT_TOKEN')
    const app = await discord('/applications/@me')
    if ((BigInt(app.flags_new ?? app.flags ?? 0) & GUILD_MEMBERS_FLAGS) === 0n)
      throw new HttpError(400, '還沒打開 Server Members Intent，請到 Discord Developer Portal 的 Bot 頁打開並儲存，再按「立即檢查」')
    const [appSettings] = await db('app_settings?select=discord_guild_id')
    const guildId = appSettings?.discord_guild_id
    if (!guildId) throw new HttpError(400, '還沒填夜城伺服器 ID，請先到「通知設定」填寫')

    const members: Any[] = []
    for (let after = '0'; ; ) {
      if (Date.now() > until) throw new HttpError(503, '成員太多，這次沒讀完，請稍後再試')
      const page: Any[] = await discord(`/guilds/${guildId}/members?limit=1000&after=${after}`, true)
      members.push(...page)
      if (page.length < 1000) break
      after = page.reduce((x, m) => (newer(m.user.id, x) ? m.user.id : x), after)
    }
    const here = new Set(members.map((m) => m.user.id))
    const saved: Any[] = await db('discord_newcomers?select=discord_id')
    const gone = saved.map((x) => x.discord_id).filter((id) => !here.has(id))
    const { people, checked } = findNewcomers(members, guildId)
    const added = await rpc('discord_newcomers_apply', { p_people: people, p_gone: gone, p_checked: checked })
    return { enabled: true, found: people.length, added }
  } catch (e) {
    await db('discord_newcomers_state?id=eq.true', {
      method: 'PATCH',
      body: JSON.stringify({ error: (e as Error).message.slice(0, 500) }),
    }).catch(() => {})
    throw e
  }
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
    const body = await req.json().catch(() => null)
    const task = body?.task
    const caller = await authorize(req, state.sync_key, task === 'match')
    if (task === 'match') return json({ matches: await matchNames(body.names) })
    // 統計的錯誤記在自己的狀態裡，不影響活動與人數的同步狀態
    if (task === 'activity') return json({ activity: await activity(45_000) })
    if (task === 'newcomers') return json({ newcomers: await newcomers(60_000) })
    allowed = true
    await removeImportedPosts()
    const result = await sync()
    // 每天的排程順便檢查新成員、更新發言次數
    if (caller === 'cron' && result.enabled) await newcomers(30_000).catch((e) => console.error(e))
    if (caller === 'cron' && result.enabled) await activity(60_000).catch((e) => console.error(e))
    return json(result)
  } catch (e) {
    console.error(e)
    const message = (e as Error).message
    if (allowed) await saveState({ error: message.slice(0, 500) }).catch(() => {})
    return json({ error: message }, e instanceof HttpError ? e.status : 500)
  }
}

if (g.Deno?.serve) g.Deno.serve(handler)
