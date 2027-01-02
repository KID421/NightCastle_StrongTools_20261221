import DOMPurify from 'dompurify'
import { signUrls } from './signedUrls'

/** 舊版日誌是純文字，新版是 HTML */
export const isHtml = (s: string) => /^\s*<(p|h[1-6]|ul|ol|blockquote|div|img|hr|pre)[\s>]/i.test(s)

const escape = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export function plainToHtml(s: string) {
  if (!s.trim()) return ''
  return s
    .split(/\n{2,}/)
    .map((para) => `<p>${escape(para).replace(/\n/g, '<br>')}</p>`)
    .join('')
}

export const toHtml = (body: string) => (isHtml(body) ? body : plainToHtml(body))

const YOUTUBE = /^https:\/\/(www\.)?(youtube\.com|youtube-nocookie\.com)\/embed\//

let hooked = false
function hook() {
  if (hooked) return
  hooked = true
  DOMPurify.addHook('uponSanitizeElement', (node, data) => {
    // 影片只允許 YouTube 內嵌
    if (data.tagName === 'iframe') {
      const src = (node as Element).getAttribute('src') ?? ''
      if (!YOUTUBE.test(src)) node.parentNode?.removeChild(node)
    }
  })
  // style 只保留置中／靠左
  DOMPurify.addHook('uponSanitizeAttribute', (_node, data) => {
    if (data.attrName === 'style' && !/^\s*text-align:\s*(left|center);?\s*$/i.test(data.attrValue)) {
      data.keepAttr = false
    }
  })
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'A') {
      node.setAttribute('target', '_blank')
      node.setAttribute('rel', 'noopener noreferrer nofollow')
    }
  })
}

/** 顯示前一律消毒，避免有人塞入惡意程式碼 */
export function sanitize(html: string) {
  hook()
  return DOMPurify.sanitize(html, {
    ADD_TAGS: ['iframe'],
    ADD_ATTR: ['allow', 'allowfullscreen', 'frameborder', 'data-path', 'data-youtube-video', 'target'],
  })
}

/** 內文中自己上傳的圖片路徑（存在 data-path） */
export function imagePaths(html: string) {
  return [...html.matchAll(/data-path="([^"]+)"/g)].map((m) => m[1])
}

/** 存檔前拿掉圖片的限時網址，只留路徑 */
export function stripSignedSrc(html: string) {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  doc.querySelectorAll('img[data-path]').forEach((img) => img.removeAttribute('src'))
  return doc.body.innerHTML
}

/** 把 data-path 換成可以看的限時網址。thumb：先用縮圖 */
export async function hydrateImages(html: string, bucket: string, thumb = false) {
  const paths = imagePaths(html)
  if (!paths.length) return html
  return withUrls(html, await signUrls(paths, bucket, thumb))
}

/** 把 data-path 換成已經拿到的網址 */
export function withUrls(html: string, urls: Record<string, string>) {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  doc.querySelectorAll<HTMLImageElement>('img[data-path]').forEach((img) => {
    const url = urls[img.dataset.path ?? '']
    if (url) img.setAttribute('src', url)
  })
  return doc.body.innerHTML
}

export function htmlToText(html: string) {
  const doc = new DOMParser().parseFromString(sanitize(html), 'text/html')
  doc.querySelectorAll('br').forEach((b) => b.replaceWith('\n'))
  doc.querySelectorAll('p, h1, h2, h3, li, blockquote').forEach((el) => el.append(' '))
  return (doc.body.textContent ?? '').replace(/\s+/g, ' ').trim()
}

export function excerpt(body: string, n = 90) {
  const t = isHtml(body) ? htmlToText(body) : body.replace(/\s+/g, ' ').trim()
  return t.length > n ? t.slice(0, n) + '…' : t
}

/** 中文約每分鐘 400 字 */
export function readingMinutes(body: string) {
  const t = isHtml(body) ? htmlToText(body) : body
  return Math.max(1, Math.round(t.replace(/\s/g, '').length / 400))
}

/** 從內文抓出 #標籤 與 @標記的夥伴（存到資料表方便篩選與通知） */
export function extractRefs(html: string) {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const tags = [...doc.querySelectorAll<HTMLElement>('span[data-type="hashtag"]')]
    .map((el) => el.dataset.id ?? el.dataset.label ?? '')
    .filter(Boolean)
  const mentions = [...doc.querySelectorAll<HTMLElement>('span[data-type="mention"]')]
    .map((el) => el.dataset.id ?? '')
    .filter((id) => /^[0-9a-f-]{36}$/.test(id))
  return { tags: [...new Set(tags)], mentions: [...new Set(mentions)] }
}
