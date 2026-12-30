import { projectDates } from './projects'
import { siteBase } from './registration'

/**
 * 分享用的網址。不直接用 #/e/… ：Facebook 分享時會去掉 # 後面的部分，朋友點開會跑到登入頁。
 * 改用 ?e=… ，開啟時由 openSharedLink 轉到原本的頁面。
 */
export const shareEventUrl = (slug: string) => `${siteBase()}?e=${encodeURIComponent(slug)}`
export const shareSiteEventUrl = (id: string) => `${siteBase()}?event=${encodeURIComponent(id)}`

/** 從分享連結進來時，換成站內網址（要在路由啟動前執行） */
export function openSharedLink() {
  const q = new URLSearchParams(location.search)
  const slug = q.get('e')
  const id = q.get('event')
  if (location.hash || (!slug && !id)) return
  const path = slug ? `/e/${encodeURIComponent(slug)}` : `/site/event/${encodeURIComponent(id!)}`
  history.replaceState(null, '', `${location.pathname}#${path}`)
}

/** 分享訊息：活動名稱、日期、地點（不含網址） */
export function shareText(p: { name: string; starts_on: string | null; ends_on: string | null; location?: string | null }) {
  const lines = [p.name]
  if (p.starts_on) lines.push(`日期：${p.starts_on.slice(0, 4)}/${projectDates(p)}`)
  if (p.location) lines.push(`地點：${p.location}`)
  return lines.join('\n')
}

export function shareTargets(text: string, url: string) {
  const t = encodeURIComponent(text)
  const u = encodeURIComponent(url)
  return [
    { id: 'line', label: 'LINE', href: `https://social-plugins.line.me/lineit/share?url=${u}&text=${t}` },
    { id: 'facebook', label: 'Facebook', href: `https://www.facebook.com/sharer/sharer.php?u=${u}` },
    { id: 'threads', label: 'Threads', href: `https://www.threads.net/intent/post?text=${t}&url=${u}` },
  ]
}
