import { useEffect, useState } from 'react'

// 由 vite.config.ts 在打包時填入
declare const __APP_VERSION__: string
declare const __APP_COMMIT__: string
declare const __APP_BUILT_AT__: string

export const APP_VERSION = __APP_VERSION__
export const APP_COMMIT = __APP_COMMIT__
export const APP_BUILT_AT = __APP_BUILT_AT__

const KEY = 'nc_seen_version'
const EVENT = 'nc:version-seen'

const seen = () => localStorage.getItem(KEY)

/** 開發日誌打開後，記住看過這一版 */
export function markVersionSeen() {
  localStorage.setItem(KEY, APP_VERSION)
  window.dispatchEvent(new Event(EVENT))
}

/** 這個版本的更新內容還沒看過 */
export function useNewVersion() {
  const [isNew, setIsNew] = useState(() => seen() !== APP_VERSION)
  useEffect(() => {
    const update = () => setIsNew(seen() !== APP_VERSION)
    window.addEventListener(EVENT, update)
    return () => window.removeEventListener(EVENT, update)
  }, [])
  return isNew
}
