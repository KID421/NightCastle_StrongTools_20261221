import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from './supabase'

/**
 * 機器人給的專用報名連結 #/e/<活動>?k=<代碼>（0099）：不用登入，只能用那個 Discord 帳號報名那一場，報名成功就失效。
 * 代碼讀到後馬上從網址拿掉，改存在這個分頁，避免分享網址時一起傳出去。
 */
export interface RegLink {
  token: string
  /** 夜城伺服器暱稱 */
  name: string
  transfer_info: string | null
  /** 沒有 Discord 的人（0101），名字是夥伴填的 */
  guest?: boolean
}

const key = (slug: string) => `nc_reg_link_${slug.toLowerCase()}`
const read = (slug: string) => {
  try {
    return sessionStorage.getItem(key(slug))
  } catch {
    return null
  }
}
export const forgetRegLink = (slug: string) => {
  try {
    sessionStorage.removeItem(key(slug))
  } catch {
    // 存不了的瀏覽器本來就沒有東西要刪
  }
}

/** undefined＝沒有專用連結，null＝確認中，'bad'＝用過或過期 */
export function useRegLink(slug: string): RegLink | null | undefined | 'bad' {
  const [params, setParams] = useSearchParams()
  const fromUrl = params.get('k')
  const [token, setToken] = useState(() => fromUrl ?? read(slug))
  const [info, setInfo] = useState<RegLink | null | 'bad'>(null)

  useEffect(() => {
    if (!fromUrl) return
    setToken(fromUrl)
    try {
      sessionStorage.setItem(key(slug), fromUrl)
    } catch {
      // 存不了時，重新整理後要回 Discord 再按一次
    }
    setParams(
      (p) => {
        p.delete('k')
        return p
      },
      { replace: true },
    )
  }, [fromUrl, slug, setParams])

  useEffect(() => {
    if (!token) return
    let alive = true
    setInfo(null)
    void supabase.rpc('reg_link_info', { p_link: token }).then(({ data }) => {
      const d = data as (Omit<RegLink, 'token'> & { slug: string }) | null
      if (alive) setInfo(d && d.slug === slug.toLowerCase() ? { ...d, token } : 'bad')
    })
    return () => {
      alive = false
    }
  }, [token, slug])

  return token ? info : undefined
}

/** 夜城裡「報名與點餐」按鈕的網址，手機點了會打開 Discord App。還沒發送按鈕時是 null */
export function useRegPanelUrl(enabled: boolean): string | null {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!enabled) return
    let alive = true
    void supabase.rpc('reg_panel_url').then(({ data }) => alive && setUrl((data as string | null) ?? null))
    return () => {
      alive = false
    }
  }, [enabled])
  return enabled ? url : null
}
