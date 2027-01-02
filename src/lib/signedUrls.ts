import { supabase } from './supabase'

/** 縮圖和原圖放在同一個資料夾，檔名是「原檔名.thumb」（0056 的權限規則也看這個字尾） */
export const thumbPath = (path: string) => `${path}.thumb`

const STORE = 'nc_signed_urls'
const HOUR = 3600
/** 網址重複使用，瀏覽器才認得是同一張圖。收據等敏感檔案維持 1 小時 */
const ttlOf = (bucket: string) => (bucket === 'project-photos' ? 24 * HOUR : HOUR)
/** 沒有縮圖的舊圖，10 分鐘內不再詢問 */
const MISS_MS = 10 * 60_000

/** url 為 null＝沒有這個檔案（只用在縮圖） */
type Entry = { url: string | null; until: number }

const cache = new Map<string, Entry>()
try {
  const now = Date.now()
  const saved = JSON.parse(localStorage.getItem(STORE) ?? '[]') as [string, Entry][]
  for (const [k, e] of saved) if (e.until > now) cache.set(k, e)
} catch {
  // 讀不到就重新取得
}

const persist = () => {
  const now = Date.now()
  for (const [k, e] of cache) if (e.until <= now) cache.delete(k)
  try {
    localStorage.setItem(STORE, JSON.stringify([...cache]))
  } catch {
    // 空間滿了或被停用，只留在記憶體
  }
}

export function clearSignedUrls() {
  epoch++
  cache.clear()
  try {
    localStorage.removeItem(STORE)
  } catch {
    // 同上
  }
}

/** 登出或換帳號後，舊網址不留給下一個人；進行中的請求也不寫回 */
let epoch = 0
supabase.auth.onAuthStateChange((event) => {
  if (event === 'SIGNED_OUT') clearSignedUrls()
})

const keyOf = (bucket: string, path: string) => `${bucket}|${path}`
const lookup = (bucket: string, path: string) => {
  const e = cache.get(keyOf(bucket, path))
  return e && e.until > Date.now() ? e : undefined
}

export function forgetSignedUrls(paths: string[], bucket: string) {
  for (const p of paths) cache.delete(keyOf(bucket, p))
  persist()
}

/** 同一瞬間的要求併成一次，例如一頁有很多各自顯示圖片的卡片 */
const waiting = new Map<string, { paths: Set<string>; done: Promise<void> }>()

function request(bucket: string, paths: string[]) {
  let batch = waiting.get(bucket)
  if (!batch) {
    const set = new Set<string>()
    batch = {
      paths: set,
      done: Promise.resolve().then(async () => {
        waiting.delete(bucket)
        const all = [...set]
        const chunks = Array.from({ length: Math.ceil(all.length / 200) }, (_, i) => all.slice(i * 200, i * 200 + 200))
        const ttl = ttlOf(bucket)
        const started = epoch
        await Promise.all(
          chunks.map(async (part) => {
            const { data } = await supabase.storage.from(bucket).createSignedUrls(part, ttl)
            if (started !== epoch) return
            if (!data) return
            const now = Date.now()
            for (const d of data) {
              if (!d.path) continue
              // 剩六分之一時間就換新，避免頁面開著時過期
              if (d.signedUrl) cache.set(keyOf(bucket, d.path), { url: d.signedUrl, until: now + ((ttl * 5) / 6) * 1000 })
            }
            for (const p of part)
              if (p.endsWith('.thumb') && !lookup(bucket, p)) cache.set(keyOf(bucket, p), { url: null, until: now + MISS_MS })
          }),
        )
        persist()
      }),
    }
    waiting.set(bucket, batch)
  }
  paths.forEach((p) => batch.paths.add(p))
  return batch.done
}

/** 已經有的網址。thumb：有縮圖就給縮圖，沒有才給原圖；還不確定有沒有縮圖時不回傳 */
export function cachedUrls(paths: string[], bucket: string, thumb = false) {
  const out: Record<string, string> = {}
  for (const p of paths) {
    const small = thumb ? lookup(bucket, thumbPath(p)) : undefined
    if (thumb && !small) continue
    const url = small?.url ?? lookup(bucket, p)?.url
    if (url) out[p] = url
  }
  return out
}

/** 私人檔案的限時網址；讀不到的檔案不會出現在結果裡 */
export async function signUrls(paths: string[], bucket: string, thumb = false) {
  const want = thumb ? paths.flatMap((p) => [thumbPath(p), p]) : paths
  const need = [...new Set(want)].filter((p) => !lookup(bucket, p))
  if (need.length) await request(bucket, need)
  return cachedUrls(paths, bucket, thumb)
}

/** 先把圖片下載到瀏覽器；回傳有沒有成功 */
export function preloadImage(url: string) {
  const img = new Image()
  img.src = url
  return img.decode().then(
    () => true,
    () => false,
  )
}
