import { TAG_CHARS } from '../components/editor/tagChars'

/**
 * 全站文字欄位共用的 Markdown。只解析成資料，由 MentionText 畫成畫面，過程中不產生 HTML，
 * 所以輸入 <script> 之類的內容只會照字面顯示。
 *
 * 沒有直接用現成套件，是因為一般規則對中文聊天文字不友善：
 *   **「重點」**文字 不會變粗、18:00~20:00 會變刪除線、行首空白會變程式碼區塊。
 *
 * 另外支援平台自己的標記（規則要和資料庫的觸發器一致，見 0016、0092）：
 *   @[名字](member:成員ID)、#標籤、#[活動名稱](/e/報名網址)
 */
export type Inline =
  | { type: 'text'; text: string }
  | { type: 'br' }
  | { type: 'code'; text: string }
  | { type: 'strong' | 'em' | 'del'; children: Inline[] }
  | { type: 'link'; url: string; children: Inline[] }
  | { type: 'url'; url: string }
  | { type: 'mention'; id: string; label: string }
  | { type: 'event'; path: string; name: string }
  | { type: 'tag'; tag: string }

export interface ListItem {
  /** 待辦清單的勾選狀態；一般清單是 undefined */
  done?: boolean
  text: Inline[]
  children: Block[]
}
export type Block =
  | { type: 'p'; text: Inline[] }
  | { type: 'heading'; level: number; text: Inline[] }
  | { type: 'list'; ordered: boolean; start: number; items: ListItem[] }
  | { type: 'quote'; children: Block[] }
  | { type: 'code'; text: string }
  | { type: 'hr' }
  | { type: 'table'; align: ('left' | 'center' | 'right' | undefined)[]; head: Inline[][]; rows: Inline[][][] }

const MAX_DEPTH = 8

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const MENTION = new RegExp(`@\\[([^\\]\\n]{1,64})\\]\\(member:(${UUID})\\)`, 'y')
const EVENT = /#\[([^\]\n]{1,64})\]\((\/(?:e|site\/event)\/[A-Za-z0-9_-]{1,80})\)/y
const TAG = new RegExp(`#(${TAG_CHARS}{1,40})`, 'y')
const URL = /https?:\/\/[^\s<>"'，。！？「」（）]+[^\s<>"'.,!?，。！？「」（）)]/y
// 圖片也當成連結：不自動載入外部圖片，避免看的人被追蹤
const LINK = /!?\[([^[\]\n]{1,200})\]\(((?:https?:\/\/|mailto:)(?:[^\s()<>]|\([^\s()<>]*\))+)(?:\s+"[^"\n]*")?\)/y
const CODE = /(`{1,2})(?!`)([^\n]*?[^`\n])\1(?!`)/y
const STRONG_EM = /\*\*\*(?![*\s])([^*\n]+)\*\*\*(?!\*)/y
const STRONG = /\*\*(?!\*)(\S|\S.*?\S)\*\*(?!\*)/y
const STRONG_U = /__(?!_)([\p{L}\p{N}]|[\p{L}\p{N}].*?[^\s_])__(?![A-Za-z0-9_])/uy
const EM = /\*(?![*\s])((?:\*\*[^*\n]+\*\*|[^*\n])+)\*(?!\*)/y
const EM_U = /_([\p{L}\p{N}]|[\p{L}\p{N}][^_\n]*[\p{L}\p{N}])_(?![A-Za-z0-9_])/uy
const DEL = /~~(?!~)(\S|\S.*?\S)~~(?!~)/y
const ESCAPABLE = '\\`*_~[]()#>+-.!|'

const WORD = /[A-Za-z0-9]/

function at(re: RegExp, text: string, i: number) {
  re.lastIndex = i
  return re.exec(text)
}

/** before：這段文字前面的那個字，用來判斷 #標籤 前面是不是空白 */
export function parseInline(text: string, before = '', depth = 0, inLink = false): Inline[] {
  const out: Inline[] = []
  let buf = ''
  const flush = () => {
    if (buf) out.push({ type: 'text', text: buf })
    buf = ''
  }
  const push = (node: Inline) => {
    flush()
    out.push(node)
  }
  const inner = (s: string, prev: string, link = inLink) => parseInline(s, prev, depth + 1, link)

  for (let i = 0; i < text.length; ) {
    const c = text[i]
    const prev = i ? text[i - 1] : before
    let m: RegExpExecArray | null = null

    if (c === '\n') {
      push({ type: 'br' })
      i++
      continue
    }
    if (c === '\\' && i + 1 < text.length && ESCAPABLE.includes(text[i + 1])) {
      buf += text[i + 1]
      i += 2
      continue
    }
    if (c === '@' && (m = at(MENTION, text, i))) push({ type: 'mention', label: m[1], id: m[2] })
    else if (c === '#' && (m = at(EVENT, text, i))) push({ type: 'event', name: m[1], path: m[2] })
    else if (c === '#' && (!prev || /[\s(（]/.test(prev)) && (m = at(TAG, text, i))) push({ type: 'tag', tag: m[1] })
    else if (c === '`' && (m = at(CODE, text, i))) push({ type: 'code', text: m[2] })
    else if (c === 'h' && !inLink && (m = at(URL, text, i))) push({ type: 'url', url: m[0] })
    else if (depth < MAX_DEPTH) {
      if ((c === '[' || c === '!') && !inLink && (m = at(LINK, text, i)))
        push({ type: 'link', url: m[2], children: inner(m[1], '[', true) })
      else if (c === '*' && (m = at(STRONG_EM, text, i)))
        push({ type: 'strong', children: [{ type: 'em', children: inner(m[1], '*') }] })
      else if (c === '*' && (m = at(STRONG, text, i))) push({ type: 'strong', children: inner(m[1], '*') })
      // 3*4*5 是乘號，不是斜體
      else if (c === '*' && !(WORD.test(prev) && WORD.test(text[i + 1] ?? '')) && (m = at(EM, text, i)) && /\S$/.test(m[1]))
        push({ type: 'em', children: inner(m[1], '*') })
      else if (c === '_' && !/[A-Za-z0-9_]/.test(prev) && (m = at(STRONG_U, text, i)))
        push({ type: 'strong', children: inner(m[1], '_') })
      else if (c === '_' && !/[A-Za-z0-9_]/.test(prev) && (m = at(EM_U, text, i)))
        push({ type: 'em', children: inner(m[1], '_') })
      else if (c === '~' && (m = at(DEL, text, i))) push({ type: 'del', children: inner(m[1], '~') })
      else m = null
    }
    if (m) i += m[0].length
    else {
      // 沒有湊成一組的連續符號整串照原樣顯示
      const run = '*_~`'.includes(c) ? /^(.)\1*/.exec(text.slice(i, i + 200))![0] : c
      buf += run
      i += run.length
    }
  }
  flush()
  return out
}

const FENCE = /^\s*```/
const HEADING = /^(#{1,6})\s+(\S.*)$/
const HR = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/
// 「>」後面要空白，>_< 這種表情才不會變成引用
const QUOTE = /^>(?:\s+(.*))?$/
const ITEM = /^(\s*)(?:([-*+])|(\d{1,3})[.)])\s+(\S.*)$/
const TABLE_RULE = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/

const width = (s: string) => s.replace(/\t/g, '    ').length

function cells(line: string) {
  const out: string[] = []
  let cell = ''
  const s = line.trim().replace(/^\|/, '')
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\' && s[i + 1] === '|') {
      cell += '|'
      i++
    } else if (s[i] === '|') {
      out.push(cell.trim())
      cell = ''
    } else cell += s[i]
  }
  if (cell.trim()) out.push(cell.trim())
  return out
}

const isTable = (lines: string[], i: number) =>
  lines[i].includes('|') &&
  !!lines[i + 1]?.includes('|') &&
  TABLE_RULE.test(lines[i + 1]) &&
  cells(lines[i]).length === cells(lines[i + 1]).length

export function parseBlocks(text: string, depth = 0): Block[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const out: Block[] = []
  let para: string[] = []
  const flush = () => {
    if (para.length) out.push({ type: 'p', text: parseInline(para.join('\n')) })
    para = []
  }

  for (let i = 0; i < lines.length; ) {
    const line = lines[i]
    if (!line.trim()) {
      flush()
      i++
      continue
    }
    if (FENCE.test(line)) {
      const end = lines.findIndex((l, n) => n > i && /^\s*```\s*$/.test(l))
      if (end > 0) {
        flush()
        out.push({ type: 'code', text: lines.slice(i + 1, end).join('\n') })
        i = end + 1
        continue
      }
    }
    const h = HEADING.exec(line)
    if (h) {
      flush()
      out.push({ type: 'heading', level: h[1].length, text: parseInline(h[2].replace(/\s+#+\s*$/, '')) })
      i++
      continue
    }
    if (HR.test(line)) {
      flush()
      out.push({ type: 'hr' })
      i++
      continue
    }
    if (depth < MAX_DEPTH && QUOTE.test(line)) {
      flush()
      const inside: string[] = []
      for (let q; i < lines.length && (q = QUOTE.exec(lines[i])); i++) inside.push(q[1] ?? '')
      out.push({ type: 'quote', children: parseBlocks(inside.join('\n'), depth + 1) })
      continue
    }
    if (ITEM.test(line)) {
      flush()
      const [list, next] = parseList(lines, i, depth)
      out.push(list)
      i = next
      continue
    }
    if (isTable(lines, i)) {
      flush()
      const head = cells(line)
      const align = cells(lines[i + 1]).map((c) =>
        /^:.*:$/.test(c) ? 'center' : c.endsWith(':') ? 'right' : c.startsWith(':') ? 'left' : undefined,
      )
      const rows: Inline[][][] = []
      for (i += 2; i < lines.length && lines[i].includes('|'); i++) {
        const row = cells(lines[i])
        rows.push(head.map((_, n) => parseInline(row[n] ?? '')))
      }
      out.push({ type: 'table', align, head: head.map((c) => parseInline(c)), rows })
      continue
    }
    para.push(line)
    i++
  }
  flush()
  return out
}

function parseList(lines: string[], from: number, depth: number): [Block & { type: 'list' }, number] {
  const first = ITEM.exec(lines[from])!
  const base = width(first[1])
  const ordered = !first[2]
  const items: { done?: boolean; text: string; children: Block[] }[] = []
  let i = from
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) {
      // 項目之間空一行仍算同一個清單
      const next = ITEM.exec(lines[i + 1] ?? '')
      if (!next || width(next[1]) < base || (width(next[1]) < base + 2 && !next[2] !== ordered)) break
      i++
      continue
    }
    const m = HR.test(line) ? null : ITEM.exec(line)
    if (m) {
      const ind = width(m[1])
      if (ind >= base + 2 && depth < MAX_DEPTH) {
        const [child, next] = parseList(lines, i, depth + 1)
        items[items.length - 1].children.push(child)
        i = next
        continue
      }
      if (ind < base || !m[2] !== ordered) break
      const task = m[2] ? /^\[([ xX])\]\s+(.*)$/.exec(m[4]) : null
      items.push(task ? { done: task[1] !== ' ', text: task[2], children: [] } : { text: m[4], children: [] })
    } else {
      // 縮排的文字接在上一個項目後面
      const last = items[items.length - 1]
      if (width(/^\s*/.exec(line)![0]) < base + 2 || last.children.length) break
      last.text += `\n${line.trim()}`
    }
    i++
  }
  return [
    {
      type: 'list',
      ordered,
      start: first[3] ? Number(first[3]) : 1,
      items: items.map((x) => ({ ...x, text: parseInline(x.text) })),
    },
    i,
  ]
}

/* ---------- 純文字 ---------- */

export const inlineText = (nodes: Inline[]): string =>
  nodes
    .map((n) => {
      if (n.type === 'text' || n.type === 'code') return n.text
      if (n.type === 'br') return '\n'
      if (n.type === 'mention') return `@${n.label}`
      if (n.type === 'event') return `🎫${n.name}`
      if (n.type === 'tag') return `#${n.tag}`
      if (n.type === 'url') return n.url
      return inlineText(n.children)
    })
    .join('')

const blockText = (b: Block): string => {
  if (b.type === 'hr') return ''
  if (b.type === 'code') return b.text
  if (b.type === 'quote') return b.children.map(blockText).join('\n')
  if (b.type === 'table') return [b.head, ...b.rows].map((r) => r.map(inlineText).join(' ')).join('\n')
  if (b.type === 'list')
    return b.items
      .map((x, i) => {
        const mark = x.done !== undefined ? (x.done ? '☑' : '☐') : b.ordered ? `${b.start + i}.` : '・'
        return [`${mark}${mark === '・' ? '' : ' '}${inlineText(x.text)}`, ...x.children.map(blockText)].join('\n')
      })
      .join('\n')
  return inlineText(b.text)
}

/** 去掉格式符號，給卡片摘要、通知、搜尋等只能放純文字的地方 */
export const plainText = (text: string | null | undefined) =>
  text ? parseBlocks(text).map(blockText).filter(Boolean).join('\n') : ''

const styled = (nodes: Inline[]): boolean => nodes.some((n) => ['code', 'strong', 'em', 'del', 'link'].includes(n.type))

/** 有沒有用到格式，用來決定要不要顯示預覽 */
export const hasMarkdown = (text: string, inline = false) =>
  inline ? styled(parseInline(text)) : parseBlocks(text).some((b) => b.type !== 'p' || styled(b.text))
