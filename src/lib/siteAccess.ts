import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { isStaff, supabase } from './supabase'

let asked: Promise<boolean> | null = null
/** 官網有沒有對外開放（0076）。沒執行 0076 或讀取失敗時當作沒開放 */
const siteIsOpen = () => (asked ??= Promise.resolve(supabase.rpc('site_is_open')).then(({ data }) => data === true, () => false))

/** 目前這個人能不能看官網；null＝還在確認。夥伴和管理員一律看得到 */
export function useSiteAccess(): boolean | null {
  const { session, profile, loading, profileError } = useAuth()
  const [open, setOpen] = useState<boolean | null>(null)
  const staff = isStaff(profile?.role)
  // 有登入但還不知道身份時先等，免得夥伴被帶離官網
  const waiting = loading || Boolean(session && !profile && !profileError)
  const ask = !waiting && !staff
  useEffect(() => {
    if (!ask) return
    let alive = true
    void siteIsOpen().then((v) => alive && setOpen(v))
    return () => {
      alive = false
    }
  }, [ask])
  if (waiting) return null
  return staff || open
}
