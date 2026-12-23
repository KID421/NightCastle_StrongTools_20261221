import { useEffect, useState } from 'react'
import { APP_VERSION } from './version'

export interface LatestVersion {
  version: string
  title: string
}

const CHECK_EVERY = 5 * 60_000
/** 切回畫面時至少隔這麼久才再檢查一次 */
const MIN_GAP = 30_000

const isNewer = (v: string) => v.localeCompare(APP_VERSION, 'en', { numeric: true }) > 0

async function fetchLatest(): Promise<LatestVersion | null> {
  try {
    // 加上時間，避免拿到瀏覽器、CDN 或舊版 Service Worker 的快取
    const res = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' })
    if (!res.ok) return null
    const latest = (await res.json()) as LatestVersion
    return typeof latest.version === 'string' ? latest : null
  } catch {
    return null
  }
}

/** 網站發布了比目前開著的更新的版本。打開時、切回畫面時、之後每 5 分鐘檢查 */
export function useUpdate() {
  const [latest, setLatest] = useState<LatestVersion | null>(null)
  useEffect(() => {
    if (!import.meta.env.PROD) return
    let last = 0
    let alive = true
    const check = async () => {
      if (document.hidden || Date.now() - last < MIN_GAP) return
      last = Date.now()
      const found = await fetchLatest()
      if (alive && found && isNewer(found.version))
        setLatest((old) => (old?.version === found.version ? old : found))
    }
    void check()
    const timer = setInterval(check, CHECK_EVERY)
    document.addEventListener('visibilitychange', check)
    window.addEventListener('online', check)
    return () => {
      alive = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('online', check)
    }
  }, [])
  return latest
}

/** 換成新版：先把瀏覽器快取裡的首頁換新，再重新載入 */
export async function applyUpdate() {
  await fetch('./', { cache: 'reload' }).catch(() => {})
  window.location.reload()
}
