// 夜城工具人：Discord 服務台（建議箱、住客申請、定期提醒、報名與點餐；資料表見 0097～0099）
//
// 誰會呼叫：
//   - Discord：有人按按鈕、送出表單（Interactions Endpoint），每次都驗證簽章
//   - 資料庫排程：帶 x-sync-key，{"task":"remind"} 送出今天的提醒
//   - 網站：帶登入憑證。審核申請、建立樓層夥伴就可以，其他只有管理員
//
// 只會收到別人主動按的按鈕和填的表單，讀不到聊天內容，不需要 Message Content Intent，也不用 24 小時主機。
//
// 部署：Supabase Dashboard → Edge Functions → 新增 discord-bot，貼上這個檔案 → Deploy，
//       並關閉「Verify JWT」（Discord 不會帶登入憑證；身分由函式自己檢查）。
// 設定：沿用 discord-sync 的 DISCORD_BOT_TOKEN，不用另外新增。部署後到網站「Discord 服務台」→「設定」按「連接 Discord」。

// deno-lint-ignore no-explicit-any
type Any = any
const g = globalThis as Any
const env = (k: string): string | undefined => (g.Deno ? g.Deno.env.get(k) : g.process?.env?.[k]) ?? undefined

const API = 'https://discord.com/api/v10'
const ADMINISTRATOR = 1n << 3n
const MANAGE_CHANNELS = 1n << 4n
const VIEW = 1n << 10n
const SEND = 1n << 11n
const EMBED = 1n << 14n
const MANAGE_THREADS = 1n << 34n
const EPHEMERAL = 64
const PURPLE = 0x8b7cff
/** 服務台需要的權限；網站 src/lib/discordBot.ts 的邀請連結要一致 */
const NEEDED: [bigint, string][] = [
  [MANAGE_CHANNELS, '管理頻道'],
  [1n << 10n, '檢視頻道'],
  [1n << 11n, '發送訊息'],
  [1n << 14n, '嵌入連結'],
  [1n << 34n, '管理討論串'],
  [1n << 36n, '建立私人討論串'],
  [1n << 38n, '在討論串中傳送訊息'],
]

const config = () => ({
  token: (env('DISCORD_BOT_TOKEN') ?? '').trim().replace(/^Bot\s+/i, ''),
  siteUrl: env('SITE_URL') ?? 'https://kid421.github.io/NightCastle_StrongTools_20261221/',
  supabaseUrl: env('SUPABASE_URL') ?? '',
  serviceKey: env('SUPABASE_SERVICE_ROLE_KEY') ?? JSON.parse(env('SUPABASE_SECRET_KEYS') ?? '{}').default ?? '',
})

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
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

async function db(path: string, init: RequestInit = {}): Promise<Any> {
  const res = await fetch(`${config().supabaseUrl}/rest/v1/${path}`, {
    ...init,
    headers: { ...serviceHeaders(), 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  })
  const text = await res.text()
  if (!res.ok && /bot_reg_menu|reg_panel/.test(text)) throw new HttpError(400, '請先在 Supabase 執行 0099_reg_links')
  if (res.status === 404 && text.includes('bot_'))
    throw new HttpError(400, `請先在 Supabase 執行 ${text.includes('bot_floor') ? '0098_resident_floors' : '0097_discord_desk'}`)
  if (!res.ok) throw new Error(`資料庫錯誤 ${res.status}: ${text}`)
  return text ? JSON.parse(text) : null
}
const rpc = (fn: string, args: Record<string, unknown>) => db(`rpc/${fn}`, { method: 'POST', body: JSON.stringify(args) })
const patch = (path: string, body: Record<string, unknown>) => db(path, { method: 'PATCH', body: JSON.stringify(body) })

/* ---------- Discord ---------- */

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

class DiscordError extends Error {
  status: number
  constructor(status: number, code: number, message: string) {
    super(
      code === 50001 || code === 50013
        ? '機器人沒有這個頻道的權限'
        : code === 10003
          ? '找不到這個頻道，可能已經刪除'
          : `Discord 回應 ${status}：${message}`,
    )
    this.status = status
  }
}

async function discord(method: string, path: string, body?: unknown): Promise<Any> {
  const { token, siteUrl } = config()
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${API}${path}`, {
      method,
      headers: {
        Authorization: `Bot ${token}`,
        'User-Agent': `DiscordBot (${siteUrl}, 1.0)`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const data: Any = await res.json().catch(() => null)
    if (res.ok) return data
    const wait = Number(data?.retry_after ?? 1)
    if (res.status === 429 && attempt < 3 && wait <= 10) {
      await sleep(wait * 1000 + 100)
      continue
    }
    throw new DiscordError(res.status, Number(data?.code ?? 0), data?.message ?? '沒有說明')
  }
}

const isId = (v: unknown): v is string => typeof v === 'string' && /^\d{5,25}$/.test(v)
const NO_PING = { parse: [] }
const button = (custom_id: string, label: string, style: number, emoji?: string) => ({
  type: 1,
  components: [{ type: 2, custom_id, label, style, ...(emoji ? { emoji: { name: emoji } } : {}) }],
})

/* ---------- 驗證是不是 Discord 傳來的 ---------- */

const hex = (s: string) => new Uint8Array((s.match(/../g) ?? []).map((b) => parseInt(b, 16)))
let publicKey: string | null = null

async function fromDiscord(req: Request, body: string): Promise<boolean> {
  const sig = req.headers.get('x-signature-ed25519') ?? ''
  const time = req.headers.get('x-signature-timestamp') ?? ''
  if (!/^[0-9a-f]{128}$/i.test(sig) || !/^\d+$/.test(time)) return false
  // 太舊的請求不收，避免有人重送
  if (Math.abs(Date.now() / 1000 - Number(time)) > 300) return false
  publicKey ??= (await db('bot_settings?select=public_key'))?.[0]?.public_key ?? null
  if (!publicKey) return false
  const key = await crypto.subtle.importKey('raw', hex(publicKey), { name: 'Ed25519' }, false, ['verify'])
  return crypto.subtle.verify('Ed25519', key, hex(sig), new TextEncoder().encode(time + body))
}

/* ---------- 按鈕與表單 ---------- */

const label = (text: string, component: Record<string, unknown>, description?: string) => ({
  type: 18,
  label: text,
  ...(description ? { description } : {}),
  component,
})
const input = (custom_id: string, max_length: number, long: boolean, placeholder: string) => ({
  type: 4,
  custom_id,
  style: long ? 2 : 1,
  max_length,
  required: true,
  placeholder,
})

export const suggestModal = {
  custom_id: 'nc:suggest:form',
  title: '提供你的建議',
  components: [
    label('建議主題', input('title', 100, false, '例如：希望新增更多語音頻道')),
    label('詳細內容', input('content', 2000, true, '請描述你的想法')),
  ],
}

export const residentOptions: Record<string, string> = {
  adult: '包含 18 禁內容 🔞',
  monthly: '提醒我分享進度：每月 1 號',
  half_monthly: '提醒我分享進度：每月 15 號',
  monday: '提醒我分享進度：每週一',
  second_sat: '提醒我分享進度：每月第二個週六',
}

export const residentModal = {
  custom_id: 'nc:resident:form',
  title: '入住申請',
  components: [
    label('樓層名稱', input('floor', 100, false, '18 禁的樓層，名稱前面請加 🔞')),
    label('頻道名稱', input('channels', 500, true, '文字頻道：\n語音頻道（不需要就不用寫）：')),
    label('樓層用途與目前的專案', input('purpose', 1500, true, '想分享什麼、正在做的專案、簡介或相關連結')),
    label(
      '其他選項（可複選）',
      {
        type: 3,
        custom_id: 'options',
        required: false,
        min_values: 0,
        max_values: Object.keys(residentOptions).length,
        placeholder: '沒有就跳過',
        options: Object.entries(residentOptions).map(([value, text]) => ({ value, label: text })),
      },
      '提醒由機器人在你的樓層發送，申請通過後設定',
    ),
    label(
      '其他樓層管理員（可複選）',
      { type: 5, custom_id: 'managers', required: false, min_values: 0, max_values: 10, placeholder: '只有自己就跳過' },
      '你是樓層負責人，不用選自己',
    ),
  ],
}

/** 表單的答案，用 custom_id 對應 */
export function answers(data: Any): Record<string, Any> {
  const out: Record<string, Any> = {}
  for (const row of data?.components ?? []) {
    const c = row.component ?? row.components?.[0]
    if (c?.custom_id) out[c.custom_id] = c.values ?? c.value
  }
  return out
}

const personName = (member: Any, user: Any): string => member?.nick ?? user?.global_name ?? user?.username ?? '成員'

/** 先回 Discord「收到了」，在背景做完再更新那則只有本人看得到的訊息 */
function later(i: Any, work: () => Promise<Record<string, unknown>>, flags = EPHEMERAL, after?: () => Promise<void>) {
  const job = (async () => {
    let reply: Record<string, unknown>
    try {
      reply = await work()
    } catch (e) {
      console.error(e)
      reply = { content: '❌ 沒有成功，請稍後再試，或直接聯絡管理員。' }
    }
    // token 只用在網址，不需要機器人憑證
    const res = await fetch(`${API}/webhooks/${i.application_id}/${i.token}/messages/@original`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ allowed_mentions: NO_PING, ...reply }),
    })
    if (!res.ok) console.error('回覆 Discord 失敗', res.status, await res.text())
    await after?.()
  })().catch((e) => console.error(e))
  if (g.EdgeRuntime?.waitUntil) g.EdgeRuntime.waitUntil(job)
  else (g.__jobs ??= []).push(job)
  return json({ type: 5, data: { flags } })
}

const tell = (content: string) => json({ type: 4, data: { content, flags: EPHEMERAL, allowed_mentions: NO_PING } })

async function saveSuggestion(i: Any, user: Any) {
  const a = answers(i.data)
  const name = personName(i.member, user)
  const r = await rpc('bot_suggestion_add', {
    p_interaction: i.id,
    p_guild: i.guild_id ?? null,
    p_discord: user.id,
    p_name: name,
    p_title: a.title ?? '',
    p_content: a.content ?? '',
  })
  if (r.error) return { content: `❌ ${r.error}` }
  if (r.id && r.thread) {
    // 已經存進平台，貼不到 Discord 也不算失敗，把原因留給夥伴看
    try {
      await discord('POST', `/channels/${r.thread}/messages`, {
        embeds: [
          {
            title: String(a.title).slice(0, 100),
            description: String(a.content).slice(0, 2000),
            color: 0xffa500,
            fields: [{ name: '👤 建議者', value: `<@${user.id}>`, inline: true }],
            timestamp: new Date().toISOString(),
          },
        ],
        allowed_mentions: NO_PING,
      })
    } catch (e) {
      console.error(e)
      await patch(`bot_suggestions?id=eq.${r.id}`, { post_error: (e as Error).message.slice(0, 300) })
    }
  }
  return { content: '✅ 已收到你的建議，謝謝！' }
}

async function residentStart(i: Any, user: Any) {
  const r = await rpc('bot_resident_start', { p_guild: i.guild_id ?? null, p_discord: user.id })
  if (r.error) return { content: `❌ ${r.error}` }
  if (r.open_thread !== null && r.open_thread !== undefined)
    return { content: `你已經有一張等待審核的申請單${r.open_thread ? `：<#${r.open_thread}>` : '。'}` }
  return {
    embeds: [{ title: '📜 樓層規範', description: r.rules, color: PURPLE }],
    components: [button('nc:resident:write', '我已閱讀規範，開始填寫', 3, '📝')],
  }
}

async function saveApplication(i: Any, user: Any) {
  const a = answers(i.data)
  const name = personName(i.member, user)
  const resolved = i.data.resolved ?? {}
  const managers = ((a.managers ?? []) as string[])
    .filter((id) => isId(id) && id !== user.id)
    .map((id) => ({ id, name: personName(resolved.members?.[id], resolved.users?.[id]).slice(0, 100) }))
  const options = ((a.options ?? []) as string[]).filter((o) => o in residentOptions)
  const r = await rpc('bot_application_add', {
    p_interaction: i.id,
    p_guild: i.guild_id ?? null,
    p_discord: user.id,
    p_name: name,
    p_floor: a.floor ?? '',
    p_channels: a.channels ?? '',
    p_purpose: a.purpose ?? '',
    p_options: options,
    p_managers: managers,
  })
  if (r.error) return { content: `❌ ${r.error}` }

  let thread: Any
  try {
    thread = await discord('POST', `/channels/${r.channel ?? i.channel_id}/threads`, {
      name: `住客申請-${name}`.slice(0, 100),
      type: 12, // 私人討論串：只有被加入的人和能管理討論串的人看得到
      invitable: false,
      auto_archive_duration: 10080,
    })
    await discord('PUT', `/channels/${thread.id}/thread-members/${user.id}`)
    await discord('POST', `/channels/${thread.id}/messages`, {
      content: `<@${user.id}> 申請已送出，管理員會在這裡回覆你。要補充資料也可以直接在這裡說。${r.role ? `\n<@&${r.role}>` : ''}`,
      embeds: [
        {
          title: '📝 入住申請',
          color: PURPLE,
          fields: [
            { name: '樓層名稱', value: String(a.floor).slice(0, 100) },
            { name: '頻道名稱', value: String(a.channels).slice(0, 500) },
            { name: '用途與專案', value: String(a.purpose).slice(0, 1000) },
            ...(options.length ? [{ name: '其他選項', value: options.map((o) => `・${residentOptions[o]}`).join('\n') }] : []),
            { name: '負責人', value: `<@${user.id}>`, inline: true },
            ...(managers.length ? [{ name: '其他管理員', value: managers.map((m) => `<@${m.id}>`).join(' '), inline: true }] : []),
          ],
        },
      ],
      components: [button(`nc:close:${user.id}`, '關閉申請單', 2, '🔒')],
      allowed_mentions: { users: [user.id], roles: r.role ? [r.role] : [] },
    })
  } catch (e) {
    // 沒開成就整張取消，讓他可以重填
    if (thread?.id) await discord('DELETE', `/channels/${thread.id}`).catch(() => {})
    await db(`bot_applications?id=eq.${r.id}`, { method: 'DELETE' })
    throw e
  }
  await rpc('bot_application_ready', { p_id: r.id, p_thread: thread.id })
  return { content: `✅ 申請已送出，請到 <#${thread.id}> 查看。` }
}

const REG_STATUS: Record<string, string> = { paid: '報名成功', free: '報名成功', pending: '等待付款或確認收款', waitlist: '候補中' }

/** 專用連結：只回給按按鈕的人。已報名的給票券，還沒報名的給單次報名連結，都不能登入帳號 */
async function regMenu(i: Any, user: Any) {
  const r = await rpc('bot_reg_menu', { p_guild: i.guild_id ?? null, p_discord: user.id, p_name: personName(i.member, user) })
  if (r.error) return { content: `❌ ${r.error}` }
  const site = `${config().siteUrl.replace(/[#?].*$/, '').replace(/\/+$/, '')}/`
  // 每個連結一列，一則訊息最多 5 列；票券優先
  const items = [
    ...(r.tickets as Any[]).map((t) => ({
      line: `🎟️ **${t.event}**：${REG_STATUS[t.status] ?? t.status}`,
      label: `${t.meal ? '看票券、點餐' : '看我的報名'}：${t.event}`,
      url: `${site}#/r/${t.token}`,
    })),
    ...(r.events as Any[]).map((e) => ({
      line: `📝 **${e.event}**：還沒報名`,
      label: `我要報名：${e.event}`,
      url: `${site}#/e/${encodeURIComponent(e.slug)}?k=${e.token}`,
    })),
  ].slice(0, 5)
  if (!items.length) return { content: '你目前沒有進行中的報名，也沒有開放報名的活動。' }
  return {
    content: `${items.map((x) => x.line).join('\n')}\n\n下面是你專用的連結，打開就能用，不用登入。請不要傳給別人，拿到的人可以用你的名義報名或改你的點餐。${r.events.length ? '報名連結 24 小時內有效，過期再按一次按鈕就好。' : ''}`,
    components: items.map((x) => ({ type: 1, components: [{ type: 2, style: 5, label: [...x.label].slice(0, 78).join(''), url: x.url }] })),
  }
}

const lockThread = (id: string) => discord('PATCH', `/channels/${id}`, { archived: true, locked: true })

function interaction(i: Any): Response {
  if (i.type === 1) return json({ type: 1 })
  const id: string = i.data?.custom_id ?? ''
  const user = i.member?.user ?? i.user
  if (!user?.id) return tell('這個功能只能在夜城使用。')

  if (i.type === 3) {
    // 表單必須在 3 秒內直接回傳，所以這兩個不查資料庫
    if (id === 'nc:suggest') return json({ type: 9, data: suggestModal })
    if (id === 'nc:resident:write') return json({ type: 9, data: residentModal })
    if (id === 'nc:reg') return later(i, () => regMenu(i, user))
    if (id === 'nc:resident') return later(i, () => residentStart(i, user))
    if (id.startsWith('nc:close:')) {
      const perms = BigInt(i.member?.permissions ?? '0')
      if (user.id !== id.slice(9) && !(perms & (ADMINISTRATOR | MANAGE_THREADS))) return tell('只有申請人和管理員可以關閉。')
      const thread = i.channel_id
      // 封存後就不能再改訊息，所以先回覆、再封存
      return later(i, async () => ({ content: `🔒 <@${user.id}> 關閉了申請單。` }), 0, async () => {
        await rpc('bot_application_close', { p_thread: thread })
        await lockThread(thread)
      })
    }
  }
  if (i.type === 5) {
    if (id === 'nc:suggest:form') return later(i, () => saveSuggestion(i, user))
    if (id === 'nc:resident:form') return later(i, () => saveApplication(i, user))
  }
  return tell('這個按鈕已經不能用了，請找管理員重新發送。')
}

/* ---------- 網站與排程 ---------- */

/** 確認呼叫的人。回傳 null 代表排程 */
async function authorize(req: Request, staff: boolean): Promise<string | null> {
  const key = req.headers.get('x-sync-key')
  if (key) {
    const [state] = await db('discord_state?select=sync_key')
    if (!state?.sync_key || key !== state.sync_key) throw new HttpError(401, '通行碼不正確')
    return null
  }
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!token) throw new HttpError(401, '請先登入')
  const res = await fetch(`${config().supabaseUrl}/auth/v1/user`, {
    headers: { apikey: config().serviceKey, Authorization: `Bearer ${token}` },
  })
  const user: Any = res.ok ? await res.json() : null
  if (!user?.id) throw new HttpError(401, '登入已過期，請重新登入')
  const role = (await db(`profiles?id=eq.${user.id}&select=role`))?.[0]?.role
  if (role !== 'admin' && !(staff && role === 'member')) throw new HttpError(403, staff ? '只有夥伴可以操作' : '只有管理員可以操作')
  return user.id
}

async function guildId(): Promise<string> {
  const id = (await db('app_settings?select=discord_guild_id'))?.[0]?.discord_guild_id
  if (!id) throw new HttpError(400, '還沒填夜城伺服器 ID，請先到「通知設定」填寫')
  return id
}

/** 讓 Discord 把按鈕和表單傳到這個函式，並檢查機器人缺哪些權限 */
async function connect() {
  const url = `${config().supabaseUrl}/functions/v1/discord-bot`
  const app = await discord('GET', '/applications/@me')
  if (app.interactions_endpoint_url && app.interactions_endpoint_url !== url)
    throw new HttpError(409, `這個 Discord 應用程式已經接到別的網址：${app.interactions_endpoint_url}。請先到 Developer Portal 確認能不能移除。`)
  await patch('bot_settings?id=eq.true', { public_key: app.verify_key, function_url: url })
  publicKey = app.verify_key
  if (app.interactions_endpoint_url !== url) {
    try {
      // Discord 會當場呼叫這個網址測試簽章，通過才會儲存
      await discord('PATCH', '/applications/@me', { interactions_endpoint_url: url })
    } catch (e) {
      throw new HttpError(400, `Discord 連不到這個函式，請確認 discord-bot 的 Verify JWT 已關閉。（${(e as Error).message}）`)
    }
  }
  await patch('bot_settings?id=eq.true', { connected_at: new Date().toISOString() })
  return { missing: await missingPermissions(), app_id: app.id }
}

async function missingPermissions(): Promise<string[]> {
  const gid = await guildId()
  const me = await discord('GET', '/users/@me')
  const [member, roles] = await Promise.all([discord('GET', `/guilds/${gid}/members/${me.id}`), discord('GET', `/guilds/${gid}/roles`)])
  let perms = 0n
  for (const r of roles as Any[]) if (r.id === gid || member.roles.includes(r.id)) perms |= BigInt(r.permissions)
  return perms & ADMINISTRATOR ? [] : NEEDED.filter(([bit]) => !(perms & bit)).map(([, name]) => name)
}

/** 文字頻道清單，給管理員挑 */
async function channels() {
  const all: Any[] = await discord('GET', `/guilds/${await guildId()}/channels`)
  const parents = new Map(all.filter((c) => c.type === 4).map((c) => [c.id, c]))
  return all
    .filter((c) => c.type === 0)
    .sort((a, b) => (parents.get(a.parent_id)?.position ?? -1) - (parents.get(b.parent_id)?.position ?? -1) || a.position - b.position)
    .map((c) => ({ id: c.id, name: c.name, parent: parents.get(c.parent_id)?.name ?? null }))
}

/** 查人的名稱；查不到的不回傳 */
async function names(users: unknown) {
  const gid = await guildId()
  const out: Record<string, string> = {}
  for (const id of (Array.isArray(users) ? users : []).filter(isId).slice(0, 100)) {
    const m = await discord('GET', `/guilds/${gid}/members/${id}`).catch((e) => {
      if (e instanceof DiscordError && e.status === 404) return null
      throw e
    })
    if (m) out[id] = personName(m, m.user)
  }
  return out
}

const panels: Record<string, { column: string; message: Record<string, unknown> }> = {
  suggest: {
    column: 'suggest_panel',
    message: {
      embeds: [{ title: '📬 社群建議箱', description: '對夜城有什麼想法嗎？\n按下方按鈕告訴我們。', color: PURPLE }],
      components: [button('nc:suggest', '投遞建議', 1, '💡')],
    },
  },
  resident: {
    column: 'resident_panel',
    message: {
      embeds: [{ title: '🎫 住客登記', description: '想在開發者大樓有自己的樓層嗎？\n按下方按鈕看規範、填寫申請。', color: PURPLE }],
      components: [button('nc:resident', '入住申請', 3, '📩')],
    },
  },
  reg: {
    column: 'reg_panel',
    message: {
      embeds: [{ title: '🎟️ 活動報名與點餐', description: '用手機也能報名、看票券、點餐，不用登入網站。\n按下方按鈕，機器人會給你專用連結，只有你看得到。', color: PURPLE }],
      components: [button('nc:reg', '報名與點餐', 1, '🎫')],
    },
  },
}

/** 發送按鈕面板；原本發過的會刪掉 */
async function sendPanel(kind: unknown, channel: unknown) {
  const p = panels[String(kind)]
  if (!p || !isId(channel)) throw new HttpError(400, '請選擇頻道')
  const [s] = await db('bot_settings?select=*')
  if (!s?.connected_at) throw new HttpError(400, '請先按「連接 Discord」')
  const ch = await discord('GET', `/channels/${channel}`)
  if (ch.guild_id !== (await guildId()) || ch.type !== 0) throw new HttpError(400, '請選夜城的文字頻道')
  const m = await discord('POST', `/channels/${channel}/messages`, { ...p.message, allowed_mentions: NO_PING })
  await patch('bot_settings?id=eq.true', { [p.column]: { channel_id: channel, message_id: m.id } })
  const old = s[p.column]
  if (old) await discord('DELETE', `/channels/${old.channel_id}/messages/${old.message_id}`).catch((e) => console.error(e))
  return { channel_id: channel, message_id: m.id }
}

async function sendReminder(r: Any, s: Any, test = false) {
  await discord('POST', `/channels/${r.channel_id}/messages`, {
    ...(r.mention_id ? { content: `<@${r.mention_id}> 來分享進度囉！` } : {}),
    embeds: [
      {
        title: test ? `（測試）${s.remind_title}`.slice(0, 256) : s.remind_title,
        description: r.adult ? s.remind_text_adult : s.remind_text,
        color: PURPLE,
      },
    ],
    allowed_mentions: { users: r.mention_id && !test ? [r.mention_id] : [] },
  })
}

async function remind() {
  const until = Date.now() + 100_000
  const [s] = await db('bot_settings?select=remind_title,remind_text,remind_text_adult')
  const due: Any[] = await rpc('bot_reminders_due', {})
  let sent = 0
  let failed = 0
  for (const r of due) {
    if (Date.now() > until) break // 沒送完的由下一次排程補送
    if (!(await rpc('bot_reminder_claim', { p_id: r.id }))) continue
    try {
      await sendReminder(r, s)
      sent++
    } catch (e) {
      failed++
      await patch(`bot_reminders?id=eq.${r.id}`, { last_error: (e as Error).message.slice(0, 300) })
    }
    await sleep(300)
  }
  if (failed) await rpc('bot_reminders_failed', { p_count: failed })
  return { sent, failed }
}

async function testReminder(id: unknown) {
  const [r] = await db(`bot_reminders?id=eq.${encodeURIComponent(String(id))}`)
  if (!r) throw new HttpError(404, '找不到這則提醒，請重新整理')
  const [s] = await db('bot_settings?select=remind_title,remind_text,remind_text_adult')
  await sendReminder(r, s, true)
}

/** 審核結果先存起來再通知；通知失敗只提醒，不還原 */
async function review(body: Any, actor: string) {
  const a = await rpc('bot_application_review', { p_id: body.id, p_status: body.status, p_note: body.note ?? '', p_actor: actor })
  if (a.error) throw new HttpError(409, a.error)
  const ok = a.status === 'approved'
  try {
    if (!a.thread_id || a.thread_closed) throw new Error('討論串已經關閉')
    await discord('POST', `/channels/${a.thread_id}/messages`, {
      content: `<@${a.discord_id}>`,
      embeds: [
        {
          title: ok ? '✅ 入住申請通過' : '這次的入住申請沒有通過',
          description: a.note ?? (ok ? '管理員會幫你建立樓層，請稍等。' : '想了解原因，可以直接在這裡詢問。'),
          color: ok ? 0x3ec47e : 0xf0746b,
        },
      ],
      allowed_mentions: { users: [a.discord_id] },
    })
    return {}
  } catch (e) {
    return { warning: `已儲存，但沒有通知到申請人：${(e as Error).message}` }
  }
}

/** 建立樓層：類別、文字頻道、選填的語音頻道。只新增，不會改到現有的頻道 */
async function buildFloor(body: Any) {
  const name = (v: unknown) => String(v ?? '').trim().slice(0, 100)
  const [category, text, voice] = [name(body.category), name(body.text), name(body.voice)]
  if (!category || !text) throw new HttpError(400, '請填寫樓層名稱和文字頻道名稱')
  const missing = await missingPermissions()
  if (missing.includes('管理頻道')) throw new HttpError(400, '機器人還沒有「管理頻道」權限，請管理員到「設定」按「重新檢查」，再按「補上權限」')
  const gid = await guildId()
  const a = await rpc('bot_floor_claim', { p_id: body.id })
  if (a.error) throw new HttpError(409, a.error)

  const row = `bot_applications?id=eq.${a.id}`
  let ids: Record<string, string> = a.floor_ids ?? {}
  try {
    // 上次建到一半就接著建；類別已經被刪掉的話重新來過
    if (ids.category)
      await discord('GET', `/channels/${ids.category}`).catch((e) => {
        if (!(e instanceof DiscordError && e.status === 404)) throw e
        ids = {}
      })
    const me = await discord('GET', '/users/@me')
    const owners: string[] = [...new Set([a.discord_id, ...a.managers.map((m: Any) => m.id)])].filter(isId)
    // 只能給機器人自己也有的權限。「管理權限」只有伺服器管理員能給，所以不在這裡
    const permission_overwrites = [
      ...(body.hidden ? [{ id: gid, type: 0, deny: String(VIEW) }] : []),
      { id: me.id, type: 1, allow: String(VIEW | SEND | EMBED) },
      ...owners.map((id) => ({ id, type: 1, allow: String(VIEW | SEND | MANAGE_CHANNELS) })),
    ]
    const nsfw = Boolean(body.adult)
    const make = async (key: string, channel: Record<string, unknown>) => {
      if (ids[key]) return
      const c = await discord('POST', `/guilds/${gid}/channels`, { ...channel, permission_overwrites })
      ids = { ...ids, [key]: c.id }
      await patch(row, { floor_ids: ids })
    }
    await make('category', { name: category, type: 4 })
    await make('text', { name: text, type: 0, parent_id: ids.category, nsfw })
    if (voice) await make('voice', { name: voice, type: 2, parent_id: ids.category, nsfw })
    await patch(row, { floor_done: true })
  } catch (e) {
    await patch(row, { floor_claimed_at: null }).catch(() => {})
    const why = e instanceof DiscordError && e.status === 403 ? '機器人的權限不夠，請管理員到「設定」重新檢查' : (e as Error).message
    throw new HttpError(502, `樓層沒有建好：${why}。再按一次會接著建剩下的。`)
  }

  try {
    if (!a.thread_id || a.thread_closed) throw new Error('討論串已經關閉')
    await discord('POST', `/channels/${a.thread_id}/messages`, {
      content: `<@${a.discord_id}> 你的樓層開好了：<#${ids.text}>${ids.voice ? `、<#${ids.voice}>` : ''}`,
      allowed_mentions: { users: [a.discord_id] },
    })
    return {}
  } catch (e) {
    return { warning: `樓層已建立，但沒有通知到申請人：${(e as Error).message}` }
  }
}

async function closeApplication(id: unknown) {
  const [a] = await db(`bot_applications?id=eq.${encodeURIComponent(String(id))}&select=thread_id`)
  if (!a?.thread_id) throw new HttpError(404, '找不到討論串，請重新整理')
  await lockThread(a.thread_id).catch((e) => {
    if (!(e instanceof DiscordError && e.status === 404)) throw e // 已經刪掉就當作關好了
  })
  await rpc('bot_application_close', { p_thread: a.thread_id })
}

export async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  try {
    const text = await req.text()
    if (req.headers.has('x-signature-ed25519')) {
      if (!(await fromDiscord(req, text))) return new Response('invalid request signature', { status: 401 })
      return interaction(JSON.parse(text))
    }
    let body: Any = null
    try {
      body = JSON.parse(text)
    } catch {
      // 下面會回「不支援的操作」
    }
    const task = body?.task
    const staff = task === 'review' || task === 'build' || task === 'close'
    const actor = await authorize(req, staff)
    if (!config().token) throw new HttpError(400, '還沒設定 DISCORD_BOT_TOKEN，請到 Supabase 的 Edge Functions → Secrets 新增')
    if (task === 'remind') return json(await remind())
    if (!actor) throw new HttpError(403, '排程不能做這個操作')
    if (task === 'connect') return json(await connect())
    if (task === 'channels') return json({ channels: await channels() })
    if (task === 'names') return json({ names: await names(body.users) })
    if (task === 'panel') return json({ panel: await sendPanel(body.kind, body.channel) })
    if (task === 'test') return json({ ok: await testReminder(body.id).then(() => true) })
    if (task === 'review') return json(await review(body, actor))
    if (task === 'build') return json(await buildFloor(body))
    if (task === 'close') return json({ ok: await closeApplication(body.id).then(() => true) })
    throw new HttpError(400, '不支援的操作')
  } catch (e) {
    console.error(e)
    return json({ error: (e as Error).message }, e instanceof HttpError ? e.status : e instanceof DiscordError ? 502 : 500)
  }
}

if (g.Deno?.serve) g.Deno.serve(handler)
