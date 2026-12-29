import { PHOTO_BUCKET, useSignedUrls } from './receipts'

/** 活動圖片（projects.photos，0075）最多幾張 */
export const MAX_EVENT_PHOTOS = 20
/** 菜單等圖片字很小，上傳時保留比一般照片大的尺寸 */
export const EVENT_PHOTO_SIDE = 2400

/** 「static:」開頭的是放在網站 public/ 裡的圖片（例如尾牙菜單），其他是 project-photos 的檔案 */
const STATIC = 'static:'
export const isStaticPhoto = (path: string) => path.startsWith(STATIC)

/** 活動圖片的網址。thumb：小圖用縮圖 */
export function useEventPhotoUrls(paths: string[], thumb = false): Record<string, string> {
  const signed = useSignedUrls(
    paths.filter((p) => !isStaticPhoto(p)),
    PHOTO_BUCKET,
    thumb,
  )
  const out = { ...signed }
  for (const p of paths) {
    if (!isStaticPhoto(p)) continue
    const file = p.slice(STATIC.length)
    out[p] = `./${thumb ? file.replace(/\.\w+$/, '.thumb.webp') : file}`
  }
  return out
}
