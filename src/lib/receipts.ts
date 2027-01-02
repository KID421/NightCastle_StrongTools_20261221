import { useEffect, useState } from 'react'
import { cachedUrls, forgetSignedUrls, signUrls, thumbPath } from './signedUrls'
import { supabase } from './supabase'

const BUCKET = 'receipts'
export const PHOTO_BUCKET = 'project-photos'
const MAX_SIDE = 1600
const THUMB_SIDE = 640
/** 檔名是亂數、內容不會變，瀏覽器可以一直留著 */
const CACHE_CONTROL = '31536000'

async function draw(file: Blob, side: number, type: string, quality: number) {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image()
      i.onload = () => resolve(i)
      i.onerror = reject
      i.src = url
    })
    const scale = Math.min(1, side / Math.max(img.width, img.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(img.width * scale))
    canvas.height = Math.max(1, Math.round(img.height * scale))
    const ctx = canvas.getContext('2d')!
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    return await new Promise<Blob | null>((r) => canvas.toBlob(r, type, quality))
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** 上傳前在瀏覽器縮圖壓縮。WebP 0.85 比原本的 JPEG 0.82 小約四成，畫質也比較接近原圖；Safari 不會輸出 WebP，維持 JPEG */
async function compress(file: File, side: number): Promise<Blob> {
  if (file.type === 'image/gif') return file
  try {
    const webp = await draw(file, side, 'image/webp', 0.85)
    const blob = webp?.type === 'image/webp' ? webp : await draw(file, side, 'image/jpeg', 0.82)
    return blob && blob.size < file.size ? blob : file
  } catch {
    return file
  }
}

/** 列表用的小圖。GIF 會失去動畫，不做；做不出來或沒有比較小時回傳 null */
async function makeThumb(image: Blob): Promise<Blob | null> {
  if (image.type === 'image/gif') return null
  let thumb = await draw(image, THUMB_SIDE, 'image/webp', 0.78)
  // Safari 不會輸出 WebP，改用 JPEG；原圖不是 JPEG 時可能有透明背景，留給「補縮圖」處理
  if (thumb?.type !== 'image/webp') thumb = image.type === 'image/jpeg' ? await draw(image, THUMB_SIDE, 'image/jpeg', 0.78) : null
  return thumb && thumb.size < image.size ? thumb : null
}

/** 做縮圖並存在原圖旁邊；回傳有沒有存 */
export async function uploadThumb(path: string, image: Blob, bucket: string) {
  const thumb = await makeThumb(image)
  if (!thumb) return false
  const { error } = await supabase.storage
    .from(bucket)
    .upload(thumbPath(path), thumb, { contentType: thumb.type, cacheControl: CACHE_CONTROL })
  if (error) throw error
  forgetSignedUrls([thumbPath(path)], bucket)
  return true
}

/** 匯款截圖：只要看得清楚文字，壓得比一般照片小，也不另外存縮圖（WebP 約為 JPEG 的七成大小） */
async function compressSmall(file: File): Promise<Blob> {
  try {
    const webp = await draw(file, MAX_SIDE, 'image/webp', 0.6)
    // Safari 不會輸出 WebP，改用 JPEG
    const blob = webp?.type === 'image/webp' ? webp : await draw(file, MAX_SIDE, 'image/jpeg', 0.6)
    if (blob) return blob.size < file.size ? blob : file
  } catch {
    // 下面統一回報
  }
  throw new Error('這張圖片讀不出來，請改用 JPG 或 PNG，或直接截圖')
}

const extOf = (blob: Blob, file: File) =>
  ({ 'image/jpeg': 'jpg', 'image/webp': 'webp' })[blob.type] ?? (file.name.split('.').pop() ?? 'img').toLowerCase()

/** 上傳壓縮過的截圖，回傳路徑 */
export async function uploadSmall(folder: string, file: File, bucket = BUCKET) {
  const blob = await compressSmall(file)
  const path = `${folder}/${crypto.randomUUID()}.${extOf(blob, file)}`
  const { error } = await supabase.storage
    .from(bucket)
    .upload(path, blob, { contentType: blob.type || file.type, cacheControl: CACHE_CONTROL })
  if (error) throw error
  return path
}

export async function uploadReceipt(txnId: string, file: File, bucket = BUCKET, side = MAX_SIDE) {
  const blob = await compress(file, side)
  const path = `${txnId}/${crypto.randomUUID()}.${extOf(blob, file)}`
  const { error } = await supabase.storage
    .from(bucket)
    .upload(path, blob, { contentType: blob.type || file.type, cacheControl: CACHE_CONTROL })
  if (error) throw error
  // 沒有縮圖時會顯示原圖，所以縮圖失敗不算上傳失敗
  await uploadThumb(path, blob, bucket).catch(() => false)
  return path
}

export async function removeReceipts(paths: string[], bucket = BUCKET) {
  if (!paths.length) return
  const all = paths.flatMap((p) => [p, thumbPath(p)])
  const { error } = await supabase.storage.from(bucket).remove(all)
  if (error) throw error
  forgetSignedUrls(all, bucket)
}

/** 私人檔案用限時網址顯示。thumb：卡片、格子等小圖用縮圖，還沒有縮圖的舊圖會用原圖 */
export function useSignedUrls(paths: string[], bucket = BUCKET, thumb = false) {
  const [urls, setUrls] = useState<Record<string, string>>(() => cachedUrls(paths, bucket, thumb))
  const key = paths.join('|')
  useEffect(() => {
    if (!paths.length) return
    let alive = true
    void signUrls(paths, bucket, thumb).then((m) => alive && setUrls((prev) => ({ ...prev, ...m })))
    return () => {
      alive = false
    }
  }, [key, bucket, thumb])
  return urls
}
