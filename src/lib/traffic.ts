import { useEffect } from 'react'
import { supabaseAnonKey, supabaseUrl, type Role } from './supabase'

/**
 * 流量紀錄（0032）：造訪、瀏覽、點擊、登入、停留時間。
 * 只送「這次造訪到目前為止的累計」給 track_visit()，每分鐘最多一次加上離開時一次，不記錄點了什麼內容。
 */

type PageCount = [views: number, clicks: number, ms: number]
interface Visit {
  id: string
  user: string | null
  source: string | null
  logins: number
  active: number // 最後一次有動作的時間
  day: number
  pages: Record<string, PageCount>
}

const VISIT_KEY = 'nc_visit'
const VISITOR_KEY = 'nc_visitor'
const NEW_VISIT_AFTER = 30 * 60_000
const IDLE_AFTER = 5 * 60_000 // 超過這麼久沒動作就不算停留
const TICK = 5_000
const FLUSH_EVERY = 60_000

// 剛從 Discord 登入回來（AuthProvider 之後會把網址上的 code 清掉，所以要先記下來）
let freshLogin = typeof window !== 'undefined' && window.location.search.includes('code=')

let visit: Visit | null = null
let page: string | null = null
let token: string | null = null
let lastTick = 0
let lastFlush = 0
let dirty = false
let started = false
let disabled = false

const taipeiDay = (t: number) => Math.floor((t + 8 * 3600_000) / 86400_000)

function visitorId() {
  let id = localStorage.getItem(VISITOR_KEY)
  if (!id) {
    id = crypto.randomUUID()
    localStorage.setItem(VISITOR_KEY, id)
  }
  return id
}

function device() {
  const ua = navigator.userAgent
  if (/iPad|Tablet/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua)) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'tablet'
  return /Mobi|iPhone|Android/.test(ua) ? 'mobile' : 'desktop'
}

function referrerHost() {
  try {
    const host = new URL(document.referrer).hostname.toLowerCase().replace(/^www\./, '')
    return host === window.location.hostname ? null : host
  } catch {
    return null
  }
}

const save = () => visit && sessionStorage.setItem(VISIT_KEY, JSON.stringify(visit))
const stale = (v: Visit, now: number) => now - v.active > NEW_VISIT_AFTER || v.day !== taipeiDay(now)

function newVisit(now: number, source: string | null): Visit {
  return { id: crypto.randomUUID(), user: null, source, logins: 0, active: now, day: taipeiDay(now), pages: {} }
}

/** 重新整理後接續同一次造訪 */
function restore(now: number): Visit {
  try {
    const v = JSON.parse(sessionStorage.getItem(VISIT_KEY) ?? 'null') as Visit | null
    if (v && !stale(v, now)) return v
  } catch {
    // 內容壞掉就當作新的造訪
  }
  return newVisit(now, referrerHost())
}

// 放開目前造訪的鎖
let release = () => {}

/**
 * 占住這次造訪的編號。「複製分頁」會連 sessionStorage 一起複製，兩個分頁若共用編號，同一頁的時間只會留較大的；
 * 鎖已被另一個分頁拿走時，這個分頁改成新的造訪。重新整理時舊頁面的鎖可能晚一點才放開，所以等 300 毫秒。
 */
function claim(v: Visit) {
  release()
  release = () => {}
  if (!navigator.locks) return
  const wait = new AbortController()
  const timer = setTimeout(() => wait.abort(), 300)
  let done = () => {}
  const held = new Promise<void>((resolve) => (done = resolve))
  release = done
  navigator.locks
    .request(`${VISIT_KEY}:${v.id}`, { signal: wait.signal }, () => {
      clearTimeout(timer)
      return held
    })
    .catch(() => {
      if (!wait.signal.aborted || visit !== v) return
      // 複製來的數字屬於原本的分頁，不送出，直接從零開始
      begin(Date.now(), v.user)
      save()
    })
}

const countOf = (v: Visit, path: string) => (v.pages[path] ??= [0, 0, 0])

/** 把上次到現在的時間加進目前頁面（分頁有顯示、而且最近有動作才算） */
function accrue() {
  const now = Date.now()
  // 分頁在背景或電腦睡眠時計時器會停，所以一次最多算兩個間隔
  const gap = Math.min(now - lastTick, TICK * 2)
  lastTick = now
  if (!visit || !page || document.visibilityState !== 'visible' || now - visit.active > IDLE_AFTER) return
  countOf(visit, page)[2] += gap
  dirty = true
}

function flush() {
  if (!visit || !dirty || disabled || !Object.keys(visit.pages).length) return
  dirty = false
  lastFlush = Date.now()
  save()
  const pages = Object.fromEntries(Object.entries(visit.pages).map(([k, [v, c, ms]]) => [k, [v, c, Math.round(ms / 1000)]]))
  const p = { id: visit.id, visitor: visitorId(), device: device(), source: visit.source, logins: visit.logins, pages }
  // keepalive：關閉分頁時也送得出去
  fetch(`${supabaseUrl}/rest/v1/rpc/track_visit`, {
    method: 'POST',
    keepalive: true,
    headers: {
      apikey: supabaseAnonKey,
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ p }),
  })
    .then((r) => {
      if (r.status === 404) disabled = true // 還沒執行 0032，不要一直重試
      else if (!r.ok) dirty = true
    })
    .catch(() => {
      dirty = true
    })
}

/** 從目前頁面開始新的造訪 */
function begin(now: number, user: string | null) {
  visit = newVisit(now, null)
  visit.user = user
  claim(visit)
  if (page) {
    countOf(visit, page)[0] = 1
    dirty = true
  }
}

/** 結束目前的造訪，開始新的一次 */
function rotate(now: number) {
  flush()
  begin(now, null)
}

/** 有動作：太久沒動或跨日就開始新的造訪 */
function touch() {
  if (!visit) return
  const now = Date.now()
  if (stale(visit, now)) {
    lastTick = now
    rotate(now)
  }
  visit.active = now
}

function onClick(e: MouseEvent) {
  if (!e.isTrusted || !visit || !page) return
  // 只算按鈕、連結、輸入欄位，點空白處不算
  if (!(e.target as Element).closest?.('a, button, input, select, textarea, summary, [role="button"], [contenteditable="true"]')) return
  touch()
  countOf(visit, page)[1] += 1
  dirty = true
}

function start() {
  if (started) return
  started = true
  const now = Date.now()
  visit = restore(now)
  claim(visit)
  lastTick = now
  for (const type of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'scroll', 'touchmove'])
    window.addEventListener(type, touch, { passive: true, capture: true })
  window.addEventListener('click', onClick, { capture: true })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      lastTick = Date.now()
      return
    }
    // 這時已經變成 hidden，先補上最後這段時間再送出
    if (visit && page && Date.now() - visit.active <= IDLE_AFTER) {
      countOf(visit, page)[2] += Math.min(Date.now() - lastTick, TICK * 2)
      dirty = true
    }
    lastTick = Date.now()
    flush()
  })
  window.addEventListener('pagehide', flush)
  setInterval(() => {
    accrue()
    if (Date.now() - lastFlush >= FLUSH_EVERY) flush()
  }, TICK)
}

/** 網址對應到統計用的頁面名稱；代碼與編號一律去掉（票券代碼等同票券，不能記錄） */
export function trafficPath(pathname: string, role: Role | null | undefined, siteOpen: boolean): string | null {
  const p = pathname.replace(/\/+$/, '') || '/'
  if (/^\/e\/[^/]+$/.test(p)) return '/e/:slug'
  if (/^\/r\/[^/]+$/.test(p)) return '/r/:token'
  if (/^\/s\/[^/]+$/.test(p)) return '/s/:id'
  if (p === '/my') return p
  const site = /^\/site(\/(event|post)\/[^/]+|\/updates|\/privacy|\/works)?$/.exec(p)
  if (/^\/site\/works\/[^/]+$/.test(p)) return '/site/works/:id'
  if (site) return site[2] ? `/site/${site[2]}/:id` : p
  if (!role) return p === '/' && siteOpen ? '/site' : '/login'
  if (role === 'pending') return '/pending'
  // track_visit() 只收小寫字母、斜線與冒號，有「-」的網址要換寫法，否則整頁不會被記錄
  if (p === '/site-editor') return '/site/editor'
  const t = p.replace(/^\/(projects|surveys|jam|draw|boards)\/[^/]+/, '/$1/:id')
  return t in trafficPages ? t : null
}

/** 統計用的頁面名稱；路徑只能用小寫字母、「/」與「:」（0032 的 track_visit() 會丟掉其他的） */
export const trafficPages: Record<string, string> = {
  '/': '總覽',
  '/features': '所有功能',
  '/news': '最新消息',
  '/ai': '工具人 AI',
  '/polls': '投票',
  '/surveys': '問卷',
  '/works': '作品牆',
  '/surveys/:id': '問卷編輯',
  '/surveys/:id/results': '問卷結果',
  '/projects': '活動專案',
  '/projects/:id': '活動專案內頁',
  '/todos': '待辦',
  '/calendar': '行事曆',
  '/boards': '白板',
  '/boards/:id': '白板內頁',
  '/ledger': '記帳',
  '/equipment': '器材借用',
  '/street': '夜城街道',
  '/coins': '夜幣任務與商店',
  '/activity': '編輯紀錄',
  '/changelog': '開發日誌',
  '/me': '個人頁面',
  '/card': '夜城名片',
  '/members': '成員管理',
  '/settings': '通知設定',
  '/resources': '資料區',
  '/insights': '數據洞察',
  '/engagement': '活躍成員',
  '/desk': 'Discord 服務台',
  '/newcomers': '可疑新成員',
  '/site/editor': '官網編輯器',
  '/jam/:id': 'Game Jam 大螢幕',
  '/draw/:id': '抽獎大螢幕',
  '/site': '公開官網首頁',
  '/site/event/:id': '官網活動頁',
  '/site/post/:id': '官網文章',
  '/site/works': '官網作品牆',
  '/site/works/:id': '官網作品頁',
  '/site/updates': '官網更新公告',
  '/site/privacy': '隱私權政策',
  '/e/:slug': '活動報名頁',
  '/r/:token': '報名票券',
  '/my': '我的報名',
  '/s/:id': '問卷填答頁',
  '/login': '登入頁',
  '/pending': '等待審核頁',
}

/** 在 App 最上層呼叫；path 是 null 代表還在載入 */
export function useTraffic(path: string | null, userId: string | null, accessToken: string | null) {
  // 開發環境與自動化瀏覽器不列入統計
  const on = import.meta.env.PROD && !navigator.webdriver

  useEffect(() => {
    if (!on) return
    token = accessToken
    if (!userId) return
    start()
    if (!visit) return
    if (visit.user && visit.user !== userId) rotate(Date.now())
    visit.user = userId
    if (freshLogin) {
      freshLogin = false
      visit.logins += 1
      dirty = true
    }
    save()
  }, [on, userId, accessToken])

  useEffect(() => {
    if (!on || !path) return
    // 停半秒才算瀏覽，自動轉址經過的頁面不列入
    const t = setTimeout(() => {
      start()
      accrue() // 先把時間算給前一頁
      page = null // 若剛好要開始新的造訪，不要把前一頁也算進去
      touch()
      page = path
      countOf(visit!, path)[0] += 1
      dirty = true
      save()
      // 剛進站先送一次，之後每分鐘一次
      if (!lastFlush) flush()
    }, 500)
    return () => clearTimeout(t)
  }, [on, path])
}
