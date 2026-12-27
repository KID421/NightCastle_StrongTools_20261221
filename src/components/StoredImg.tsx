import { PHOTO_BUCKET, useSignedUrls } from '../lib/receipts'

/** 顯示存在 project-photos 的圖片。thumb：小圖用縮圖 */
export default function StoredImg({ path, className, alt = '', thumb }: { path: string; className?: string; alt?: string; thumb?: boolean }) {
  const url = useSignedUrls([path], PHOTO_BUCKET, thumb)[path]
  return url ? <img className={className} src={url} alt={alt} loading="lazy" /> : <div className={`skeleton ${className ?? ''}`} />
}
