// 夜城工具人：從 Discord 同步活動、公告、人數（資料表見 0035_discord_sync.sql）
//
// 誰會呼叫：
//   - 資料庫排程每 5 分鐘一次，帶 x-sync-key
//   - 管理員在網站「通知設定」按「檢查連線」或「立即同步」，帶登入憑證
// 每次都會檢查機器人狀態；同步開關打開時才匯入資料。
//
// 部署：Supabase Dashboard → Edge Functions → 新增 discord-sync，貼上這個檔案 → Deploy，
//       並關閉「Verify JWT」（排程不會帶登入憑證；身分由函式自己檢查）。
// 設定（Edge Function Secrets）：DISCORD_BOT_TOKEN＝機器人的 Token
//
// 只讀管理員勾選的公告頻道，不讀其他頻道，也不讀成員名單。

// deno-lint-ignore no-explicit-any
type Any = any
const g = globalThis as Any
const env = (k: string): string | undefined => (g.Deno ? g.Deno.env.get(k) : g.process?.env?.[k]) ?? undefined

const API = 'https://discord.com/api/v10'
const CDN = 'https://cdn.discordapp.com'
const BUCKET = 'project-photos'
const MAX_IMAGE = 8 * 1024 * 1024
const IMAGE_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' }
/** 第一次匯入每個頻道最近幾則 */
const BACKFILL = 20
/** 每次最多處理幾則，避免超過免費方案的執行時間；剩下的下一次接著做 */
const MAX_POSTS_PER_RUN = 10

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

async function upload(path: string, body: Blob, type: string) {
  const res = await fetch(`${config().supabaseUrl}/storage/v1/object/${BUCKET}/${path}`, {
    method: 'POST',
    headers: { ...serviceHeaders(), 'Content-Type': type, 'x-upsert': 'true' },
    body,
  })
  if (!res.ok) throw new Error(`圖片儲存失敗 ${res.status}`)
}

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

/* ---------- Discord 訊息 → 文章 ---------- */

interface Names {
  users: Map<string, string>
  channels: Map<string, string>
  roles: Map<string, string>
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const taipei = (d: Date, opt: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', hour12: false, ...opt }).format(d)

function timestamp(seconds: number, style: string) {
  const d = new Date(seconds * 1000)
  if (Number.isNaN(d.getTime())) return ''
  const time: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' }
  const date: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'numeric', day: 'numeric' }
  if (style === 't' || style === 'T') return taipei(d, time)
  if (style === 'd' || style === 'D') return taipei(d, date)
  return taipei(d, { ...date, ...time })
}

/** 標記、時間換成看得懂的文字；自訂表情與 @everyone 拿掉。換好的文字先收起來，避免名字裡的符號被當成格式 */
function resolveTokens(text: string, names: Names, stash: (s: string) => string) {
  return text
    .replace(/<a?:\w+:\d+>/g, '')
    .replace(/@(everyone|here)\b/g, '')
    .replace(/<@!?(\d+)>/g, (_, id) => stash(`@${names.users.get(id) ?? '成員'}`))
    .replace(/<@&(\d+)>/g, (_, id) => stash(`@${names.roles.get(id) ?? '身分組'}`))
    .replace(/<#(\d+)>/g, (_, id) => stash(`#${names.channels.get(id) ?? '頻道'}`))
    .replace(/<t:(-?\d+)(?::([tTdDfFR]))?>/g, (_, s, style) => stash(timestamp(Number(s), style ?? 'f')))
}

// 收起來的內容用不會出現在訊息裡的字元當記號
const OPEN = '\uE000'
const CLOSE = '\uE001'
const MARK = new RegExp(`${OPEN}(\\d+)${CLOSE}`, 'g')

function inline(text: string, keep: (html: string) => string): string {
  const link = (url: string, label: string) => keep(`<a href="${escapeHtml(url)}">`) + label + keep('</a>')
  let s = text
    .replace(/(`{1,2})([^`]+)\1/g, (_, _t, code) => keep(`<code>${escapeHtml(code.trim())}</code>`))
    .replace(/\\([\\*_~`|>#[\]()-])/g, (_, c) => keep(escapeHtml(c)))
    .replace(/\[([^\]\n]+)\]\(<?(https?:\/\/(?:[^\s()<>]|\([^\s()<>]*\))+)>?(?:\s+"[^"]*")?\)/g, (_, label, url) => link(url, label))
    .replace(/<(https?:\/\/[^\s>]+)>/g, (_, url) => link(url, keep(escapeHtml(url))))
    .replace(new RegExp(`https?://[^\\s<>，。！？；：、（）「」『』【】${OPEN}${CLOSE}]+`, 'g'), (url) => {
      const tail = /[.,!?;:'")\]，。！？；：、）」』]+$/.exec(url)?.[0] ?? ''
      const u = url.slice(0, url.length - tail.length)
      return link(u, keep(escapeHtml(u))) + tail
    })
  s = escapeHtml(s)
  return s
    .replace(/\*\*\*(?=\S)(.+?)\*\*\*/g, '<strong><em>$1</em></strong>')
    .replace(/\*\*(?=\S)(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/__(?=\S)(.+?)__/g, '<u>$1</u>')
    .replace(/~~(?=\S)(.+?)~~/g, '<s>$1</s>')
    .replace(/\|\|(.+?)\|\|/g, '$1')
    .replace(/\*(?=[^\s*])([^*\n]+?)\*/g, '<em>$1</em>')
    .replace(/(^|[^\w])_(?=[^\s_])([^_\n]+?)_(?!\w)/g, '$1<em>$2</em>')
}

/** Discord 的 Markdown → 網站文章用的 HTML（顯示前網站還會再消毒一次） */
export function toHtml(source: string, names: Names): string {
  const kept: string[] = []
  const keep = (html: string) => `${OPEN}${kept.push(html) - 1}${CLOSE}`
  const text = source.replace(/[\uE000\uE001]/g, '').replace(/\r\n?/g, '\n')
  // 程式碼區塊先收起來，裡面的內容不處理
  const noCode = text.replace(/```(?:[\w+-]*\n)?([\s\S]*?)```/g, (_, code) =>
    `\n${keep(`<pre><code>${escapeHtml(code.replace(/\n$/, ''))}</code></pre>`)}\n`)
  const lines = resolveTokens(noCode, names, (s) => keep(escapeHtml(s))).split('\n')

  const out: string[] = []
  let para: string[] = []
  const endPara = () => {
    if (para.length) out.push(`<p>${para.map((l) => inline(l, keep)).join('<br>')}</p>`)
    para = []
  }
  const block = new RegExp(`^${OPEN}(\\d+)${CLOSE}$`)
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trimEnd()
    const pre = block.exec(line.trim())
    if (pre && kept[Number(pre[1])].startsWith('<pre>')) {
      endPara()
      out.push(line.trim())
      continue
    }
    if (!line.trim()) {
      endPara()
      continue
    }
    const h = /^(#{1,3})\s+(.+)$/.exec(line)
    if (h) {
      endPara()
      const tag = h[1].length === 1 ? 'h2' : 'h3'
      out.push(`<${tag}>${inline(h[2], keep)}</${tag}>`)
      continue
    }
    if (/^>>>\s/.test(line)) {
      endPara()
      const rest = [line.slice(4), ...lines.slice(i + 1)]
      out.push(`<blockquote><p>${rest.map((l) => inline(l, keep)).join('<br>')}</p></blockquote>`)
      break
    }
    if (/^>\s/.test(line)) {
      endPara()
      const quote: string[] = []
      for (; i < lines.length && /^>\s/.test(lines[i]); i++) quote.push(inline(lines[i].slice(2), keep))
      i--
      out.push(`<blockquote><p>${quote.join('<br>')}</p></blockquote>`)
      continue
    }
    const list = /^\s*(?:([-*])|(\d+)\.)\s+(.+)$/
    const first = list.exec(line)
    if (first) {
      endPara()
      const ordered = first[2] !== undefined
      const items: string[] = []
      for (; i < lines.length; i++) {
        const m = list.exec(lines[i])
        if (!m || (m[2] !== undefined) !== ordered) break
        items.push(`<li><p>${inline(m[3], keep)}</p></li>`)
      }
      i--
      const start = ordered && first[2] !== '1' ? ` start="${Number(first[2])}"` : ''
      out.push(ordered ? `<ol${start}>${items.join('')}</ol>` : `<ul>${items.join('')}</ul>`)
      continue
    }
    para.push(line.replace(/^-#\s+/, ''))
  }
  endPara()
  let html = out.join('')
  // 收起來的內容可能包在另一段裡，所以換到沒有為止
  while (html.includes(OPEN)) html = html.replace(MARK, (_, n) => kept[Number(n)])
  return html
}

const toPlain = (html: string) =>
  html.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&').trim()

/** 第一行當標題（太長就截短，內文保留完整第一行） */
export function splitTitle(content: string, names: Names): { title: string; body: string } {
  const lines = content.replace(/\r\n?/g, '\n').split('\n')
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim().startsWith('```')) break
    // 清單或引用開頭的第一行當標題時去掉符號
    const plain = toPlain(toHtml(lines[i].replace(/^\s*(?:>{1,3}|[-*]|-#|\d+\.)\s+/, ''), names)).replace(/\s+/g, ' ')
    if (!plain) continue
    const chars = [...plain]
    if (chars.length > 60) return { title: chars.slice(0, 58).join('') + '…', body: lines.slice(i).join('\n') }
    return { title: plain, body: lines.slice(i + 1).join('\n') }
  }
  return { title: '', body: content }
}

interface Rendered {
  title: string
  html: string
  images: { id: string; url: string; size: number; type: string }[]
}

/** 一則訊息整理成文章；沒有內容可顯示時回傳 null */
export function renderMessage(m: Any, names: Names, url: string): Rendered | null {
  const users = new Map(names.users)
  for (const u of m.mentions ?? []) users.set(u.id, u.global_name ?? u.username)
  const n = { ...names, users }

  const { title: first, body } = splitTitle(m.content ?? '', n)
  let title = first
  const parts = [toHtml(body, n)]
  const images: Rendered['images'] = []
  const files: string[] = []
  for (const a of m.attachments ?? []) {
    const type = String(a.content_type ?? '').split(';')[0]
    if (type in IMAGE_TYPES && a.size <= MAX_IMAGE) images.push({ id: a.id, url: a.url, size: a.size, type })
    else files.push(a.filename)
  }
  // 其他機器人發的嵌入內容；貼網址自動產生的預覽不算
  for (const e of m.embeds ?? []) {
    if (e.type !== 'rich') continue
    if (e.title) {
      if (title) parts.push(`<h3>${escapeHtml(e.title)}</h3>`)
      else title = [...String(e.title)].slice(0, 100).join('')
    }
    if (e.description) parts.push(toHtml(e.description, n))
    for (const f of e.fields ?? []) parts.push(`<h3>${escapeHtml(f.name)}</h3>`, toHtml(f.value, n))
  }
  if (m.poll?.question?.text) {
    if (title) parts.push(`<h3>投票：${escapeHtml(m.poll.question.text)}</h3>`)
    else title = `投票：${[...String(m.poll.question.text)].slice(0, 100).join('')}`
    const answers = (m.poll.answers ?? []).map((a: Any) => `<li><p>${escapeHtml(a.poll_media?.text ?? '')}</p></li>`)
    parts.push(`<ul>${answers.join('')}</ul><p><a href="${url}">到 Discord 投票</a></p>`)
  }
  if (files.length) parts.push(`<p>附件：${files.map(escapeHtml).join('、')}（<a href="${url}">到 Discord 查看</a>）</p>`)

  const html = parts.filter(Boolean).join('')
  if (!title && !html && !images.length) return null
  return { title: title || '夜城公告', html, images }
}

/* ---------- 同步 ---------- */

const snowflake = (a: string, b: string) => (BigInt(a) < BigInt(b) ? -1 : BigInt(a) > BigInt(b) ? 1 : 0)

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

/** 同步一個公告頻道，回傳處理了幾則 */
async function syncChannel(channel: Any, ctx: { guildId: string; names: Names; since: Record<string, string>; ownWebhook: string | null; everyone: Any; budget: number; warnings: string[] }) {
  const messages: Any[] = await discord(`/channels/${channel.id}/messages?limit=50`)
  messages.sort((a, b) => snowflake(a.id, b.id))
  if (!ctx.since[channel.id]) {
    // 空頻道先不記，等有訊息再決定起點
    if (!messages.length) return 0
    ctx.since[channel.id] = messages[Math.max(0, messages.length - BACKFILL)].id
  }
  const since = ctx.since[channel.id]
  const known: Any[] = await db(
    `discord_posts?channel_id=eq.${channel.id}&select=message_id,post_id,edited_at&order=message_id.desc&limit=100`,
  )
  const byId = new Map(known.map((k) => [k.message_id, k]))
  let done = 0

  for (const m of messages) {
    if (done >= ctx.budget) break
    if (m.type !== 0 || snowflake(m.id, since) < 0) continue
    if (ctx.ownWebhook && m.webhook_id === ctx.ownWebhook) continue // 網站自己發的通知
    const old = byId.get(m.id)
    const edited = m.edited_timestamp ? new Date(m.edited_timestamp).getTime() : 0
    if (old && (!old.post_id || edited <= (old.edited_at ? new Date(old.edited_at).getTime() : 0))) continue

    const url = `https://discord.com/channels/${ctx.guildId}/${channel.id}/${m.id}`
    const r = renderMessage(m, ctx.names, url)
    if (!r) continue
    const postId = old?.post_id ?? crypto.randomUUID()
    const files: string[] = []
    for (const img of r.images.slice(0, 10)) {
      try {
        const res = await fetch(img.url)
        if (!res.ok) throw new Error(`圖片下載失敗 ${res.status}`)
        const path = `news/${postId}/${img.id}.${IMAGE_TYPES[img.type]}`
        await upload(path, await res.blob(), img.type)
        files.push(path)
      } catch (e) {
        console.error(e)
        ctx.warnings.push(`「${r.title}」有圖片沒有匯入`)
      }
    }
    const unused: string[] | null = await rpc('discord_apply_post', {
      p: {
        message_id: m.id,
        post_id: postId,
        channel_id: channel.id,
        channel_name: channel.name,
        created_at: m.timestamp,
        edited_at: m.edited_timestamp ?? null,
        author_id: m.author?.id ?? null,
        author_name: m.author?.global_name ?? m.author?.username ?? null,
        title: r.title,
        body: r.html,
        files,
        url,
        private: isPrivate(channel, ctx.everyone),
      },
    })
    await removeFiles(unused)
    done++
  }

  // 在 Discord 刪掉的公告：先逐則確認真的不存在才刪，避免權限變動時誤刪
  const present = new Set(messages.map((m) => m.id))
  const oldest = messages.length >= 50 ? messages[0].id : '0'
  const missing = known.filter((k) => !present.has(k.message_id) && snowflake(k.message_id, oldest) >= 0).slice(0, 5)
  for (const k of missing) {
    try {
      await discord(`/channels/${channel.id}/messages/${k.message_id}`)
    } catch (e) {
      if (e instanceof DiscordError && e.code === 10008) {
        await removeFiles(await rpc('discord_remove_post', { p_message: k.message_id }))
      }
    }
  }
  return done
}

/** 確認呼叫的人：排程（通行碼）或管理員 */
async function authorize(req: Request, syncKey: string): Promise<'cron' | 'admin'> {
  const key = req.headers.get('x-sync-key')
  if (key) {
    if (key !== syncKey) throw new HttpError(401, '通行碼不正確')
    return 'cron'
  }
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!token) throw new HttpError(401, '請先登入')
  const res = await fetch(`${config().supabaseUrl}/auth/v1/user`, {
    headers: { apikey: config().serviceKey, Authorization: `Bearer ${token}` },
  })
  const user = res.ok ? await res.json() : null
  if (!user?.id) throw new HttpError(401, '登入已過期，請重新登入')
  const rows = await db(`profiles?id=eq.${user.id}&select=role`)
  if (rows?.[0]?.role !== 'admin') throw new HttpError(403, '只有管理員可以操作')
  return 'admin'
}

async function sync(state: Any) {
  const { token, supabaseUrl } = config()
  const warnings: string[] = []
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
  await saveState({
    guild_id: guildId,
    guild_name: guild.name,
    // 0＝文字頻道，5＝公告頻道
    channels: all
      .filter((c) => c.type === 0 || c.type === 5)
      .sort((a, b) => (a.type === b.type ? a.position - b.position : b.type - a.type))
      .map((c) => ({ id: c.id, name: c.name, news: c.type === 5, private: isPrivate(c, everyone) })),
  })

  let posts = 0
  let events = 0
  if (settings?.enabled) {
    if (members !== null && online !== null) await rpc('discord_apply_counts', { p_members: members, p_online: online })

    const list: Any[] = await discord(`/guilds/${guildId}/scheduled-events?with_user_count=true`)
    events = list.length
    await rpc('discord_apply_events', { p: list.map((e) => mapEvent(e, guildId, channels, everyone)) })

    const wanted: string[] = settings.channel_ids ?? []
    if (wanted.length && !canRead) {
      warnings.push('公告沒有同步：請到 Discord Developer Portal 的 Bot 頁打開「Message Content Intent」')
    } else if (wanted.length) {
      const [notify] = await db('notify_settings?select=webhook_url')
      const ownWebhook = /\/webhooks\/(\d+)\//.exec(notify?.webhook_url ?? '')?.[1] ?? null
      const names: Names = {
        users: new Map(),
        channels: new Map(all.map((c) => [c.id, c.name])),
        roles: new Map((guild.roles ?? []).map((r: Any) => [r.id, r.name])),
      }
      const since: Record<string, string> = { ...(state.since ?? {}) }
      for (const id of wanted) {
        const channel = channels.get(id)
        if (!channel) {
          warnings.push('有一個公告頻道已刪除，或機器人看不到它')
          continue
        }
        try {
          posts += await syncChannel(channel, { guildId, names, since, ownWebhook, everyone, warnings, budget: MAX_POSTS_PER_RUN - posts })
        } catch (e) {
          if (!(e instanceof DiscordError)) throw e
          warnings.push(
            e.status === 403 ? `讀不到 #${channel.name}，請給機器人「檢視頻道」和「讀取訊息歷史」權限` : `#${channel.name}：${e.message}`,
          )
        }
      }
      await saveState({ since })
    }
  }
  await saveState({ last_ok_at: new Date().toISOString(), error: null, warnings: [...new Set(warnings)].slice(0, 10) })
  return { ok: true, enabled: Boolean(settings?.enabled), events, posts, more: posts >= MAX_POSTS_PER_RUN, warnings }
}

export async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  let allowed = false
  try {
    const [state] = await db('discord_state?select=sync_key,since')
    if (!state) throw new HttpError(400, '請先在 Supabase 執行 0035_discord_sync')
    await authorize(req, state.sync_key)
    allowed = true
    return json(await sync(state))
  } catch (e) {
    console.error(e)
    const message = (e as Error).message
    if (allowed) await saveState({ error: message.slice(0, 500) }).catch(() => {})
    return json({ error: message }, e instanceof HttpError ? e.status : 500)
  }
}

if (g.Deno?.serve) g.Deno.serve(handler)
