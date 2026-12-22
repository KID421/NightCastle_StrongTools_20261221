import { PHOTO_BUCKET, useSignedUrls } from '../lib/receipts'

/** 顯示存在 project-photos 的圖片 */
export default function StoredImg({ path, className, alt = '' }: { path: string; className?: string; alt?: string }) {
  const url = useSignedUrls([path], PHOTO_BUCKET)[path]
  return url ? <img className={className} src={url} alt={alt} /> : <div className={`skeleton ${className ?? ''}`} />
}
