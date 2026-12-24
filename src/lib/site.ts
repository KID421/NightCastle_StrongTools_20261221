/** 官網首頁的區塊（0048）。型別、預設排版與整理工具；畫面在 pages/public/SiteBlocks.tsx */

/** 編輯器裡的草稿預覽（iframe 開 #/site?preview=1）。開啟時判斷一次，在預覽裡點連結也不會變回已發布的內容 */
export const isSitePreview = typeof window !== 'undefined' && window.location.hash.includes('preview=1')

/** 內建區塊：內容來自平台資料，各只有一個，可以隱藏但不能刪除 */
export const builtinTypes = [
  'hero',
  'events_street',
  'about',
  'upcoming',
  'videos',
  'polls',
  'surveys',
  'works',
  'street',
  'sausage',
  'posts',
  'past',
  'updates',
  'social',
] as const
/** 自訂區塊：可以加很多個 */
export const customTypes = ['text', 'image', 'split', 'cards', 'gallery', 'video', 'cta', 'faq', 'divider'] as const

export type BuiltinType = (typeof builtinTypes)[number]
export type CustomType = (typeof customTypes)[number]
export type BlockType = BuiltinType | CustomType

export interface BlockItem {
  id: string
  title?: string
  body?: string
  image?: string | null
  href?: string
}

export interface Block {
  id: string
  type: BlockType
  hidden?: boolean
  /** 底色：沒設定＝透明 */
  bg?: 'panel' | 'accent'
  align?: 'left' | 'center'
  title?: string
  /** 純文字內容 */
  body?: string
  /** 圖文內容（文字區塊） */
  html?: string
  image?: string | null
  alt?: string
  /** 圖文並排時圖片在哪一邊 */
  side?: 'left' | 'right'
  size?: 's' | 'm' | 'l'
  label?: string
  href?: string
  items?: BlockItem[]
  /** 內建清單最多顯示幾筆 */
  limit?: number
  /** 主視覺：沒設定＝顯示 */
  logo?: boolean
  counts?: boolean
  buttons?: boolean
}

export const isBuiltin = (t: BlockType): t is BuiltinType => (builtinTypes as readonly string[]).includes(t)
const known = new Set<string>([...builtinTypes, ...customTypes])

export const newId = () => crypto.randomUUID().slice(0, 8)

const defaultBlock = (type: BuiltinType): Block => ({ id: type, type })
export const defaultBlocks = (): Block[] => builtinTypes.map(defaultBlock)

/** 整理存起來的排版：去掉不認得或重複的區塊；之後新增的內建區塊放在預設順序的前一個後面 */
export function normalizeBlocks(raw: unknown): Block[] {
  if (!Array.isArray(raw)) return defaultBlocks()
  const ids = new Set<string>()
  const seen = new Set<string>()
  const list: Block[] = []
  for (const b of raw as Block[]) {
    if (!b || typeof b !== 'object' || typeof b.id !== 'string' || !known.has(b.type) || ids.has(b.id)) continue
    if (isBuiltin(b.type) && seen.has(b.type)) continue
    ids.add(b.id)
    seen.add(b.type)
    list.push(b)
  }
  builtinTypes.forEach((type, i) => {
    if (seen.has(type)) return
    const prev = list.findIndex((b) => b.type === builtinTypes[i - 1])
    list.splice(prev + 1, 0, defaultBlock(type))
  })
  return list
}

interface SiteText {
  title: string
  tagline: string | null
  about: string | null
}

/** 名稱、標語、關於我們以官網設定為準（在設定頁改過也會跟著變） */
export const withSiteText = (blocks: Block[], s: SiteText): Block[] =>
  blocks.map((b) =>
    b.type === 'hero'
      ? { ...b, title: s.title, body: s.tagline ?? '' }
      : b.type === 'about'
        ? { ...b, body: s.about ?? '' }
        : b,
  )

/** 區塊用到的圖片路徑（文字區塊的圖片由 RichContent 自己處理） */
export const blockImages = (blocks: Block[]) =>
  blocks.flatMap((b) => [b.image, ...(b.items ?? []).map((i) => i.image)]).filter((p): p is string => Boolean(p))

/** 自訂區塊剛加入時的內容 */
export function createBlock(type: CustomType): Block {
  const b: Block = { id: newId(), type }
  const items = (n: number, make: (i: number) => Omit<BlockItem, 'id'>) =>
    Array.from({ length: n }, (_, i) => ({ id: newId(), ...make(i) }))
  switch (type) {
    case 'image':
      return { ...b, size: 'l' }
    case 'split':
      return { ...b, side: 'left', title: '標題', body: '寫一段介紹文字。' }
    case 'cards':
      return { ...b, title: '標題', items: items(3, (i) => ({ title: `卡片 ${i + 1}`, body: '寫一點說明。' })) }
    case 'gallery':
      return { ...b, title: '照片', items: [] }
    case 'cta':
      return { ...b, bg: 'accent', align: 'center', title: '一起來夜城', body: '寫一句邀請的話。', label: '了解更多' }
    case 'faq':
      return { ...b, title: '常見問題', items: items(2, (i) => ({ title: `問題 ${i + 1}`, body: '寫下回答。' })) }
    default:
      return b
  }
}

/** 按鈕連結：外部網址、Email，或站內路徑（/my、/site/works）。看不懂的回傳 null */
export function siteHref(value: string | undefined): { kind: 'in' | 'out'; url: string } | null {
  const v = (value ?? '').trim()
  if (!v) return null
  if (/^\/(?!\/)/.test(v)) return { kind: 'in', url: v }
  if (/^mailto:[^\s@]+@[^\s@]+$/i.test(v)) return { kind: 'out', url: v }
  if (/^[^\s@/:]+@[^\s@/]+\.[^\s@/]+$/.test(v)) return { kind: 'out', url: `mailto:${v}` }
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(v) ? v : `https://${v}`)
    if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.')) return null
    // 貼上本站網址時改成站內連結，不另開分頁
    if (typeof window !== 'undefined' && u.host === window.location.host && u.pathname === window.location.pathname)
      return { kind: 'in', url: u.hash.replace(/^#/, '') || '/site' }
    return { kind: 'out', url: u.href }
  } catch {
    return null
  }
}

/** 內容比較，不管欄位順序（資料庫的 jsonb 會重排欄位） */
export function sameBlocks(a: unknown, b: unknown) {
  const flat = (x: unknown): unknown =>
    Array.isArray(x)
      ? x.map(flat)
      : x && typeof x === 'object'
        ? Object.fromEntries(
            Object.entries(x)
              .filter(([, v]) => v !== undefined)
              .sort(([p], [q]) => (p < q ? -1 : 1))
              .map(([k, v]) => [k, flat(v)]),
          )
        : x
  return JSON.stringify(flat(a)) === JSON.stringify(flat(b))
}
