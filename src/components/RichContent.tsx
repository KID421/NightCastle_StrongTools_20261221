import { useEffect, useState, type MouseEvent } from 'react'
import { hydrateImages, imagePaths, sanitize, toHtml, withUrls } from '../lib/richtext'
import { cachedUrls, preloadImage } from '../lib/signedUrls'

/** 消毒 HTML，已經有網址的圖片直接帶上縮圖，不用先空一塊 */
const firstHtml = (body: string, bucket: string) => {
  const clean = sanitize(toHtml(body))
  const paths = imagePaths(clean)
  return paths.length ? sanitize(withUrls(clean, cachedUrls(paths, bucket, true))) : clean
}

/** 顯示日誌內容：消毒 HTML、把自己上傳的圖片換成限時網址（先縮圖，原圖下載好再換）；點圖片可放大 */
export default function RichContent({
  body,
  bucket,
  onImageClick,
  onTagClick,
}: {
  body: string
  bucket: string
  onImageClick?: (src: string) => void
  onTagClick?: (tag: string) => void
}) {
  const [html, setHtml] = useState(() => firstHtml(body, bucket))

  useEffect(() => {
    let alive = true
    const clean = sanitize(toHtml(body))
    setHtml(firstHtml(body, bucket))
    const load = async () => {
      const paths = imagePaths(clean)
      if (!paths.length) return
      const small = hydrateImages(clean, bucket, true)
      const full = hydrateImages(clean, bucket)
      const preview = sanitize(await small)
      if (alive) setHtml(preview)
      const final = sanitize(await full)
      await Promise.all(Object.values(cachedUrls(paths, bucket)).map(preloadImage))
      if (alive) setHtml(final)
    }
    void load()
    return () => {
      alive = false
    }
  }, [body, bucket])

  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement
    if (t.tagName === 'IMG' && onImageClick) {
      const path = t.dataset.path
      onImageClick((path && cachedUrls([path], bucket)[path]) || (t as HTMLImageElement).src)
    }
    const tag = t.closest<HTMLElement>('span[data-type="hashtag"]')
    if (tag && onTagClick) onTagClick(tag.dataset.id ?? tag.dataset.label ?? '')
  }

  return <div className="rich-content" onClick={onClick} dangerouslySetInnerHTML={{ __html: html }} />
}
