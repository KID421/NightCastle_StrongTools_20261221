import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase, type Profile } from '../lib/supabase'
import { refreshOwnMember, syncGuildMember, type NameSync } from '../lib/discord'

interface AuthState {
  session: Session | null
  profile: Profile | null
  /** 一般成員，而且管理員還沒對一般成員開放其他功能（0066）：只能用報名相關頁面 */
  guestLimited: boolean
  loading: boolean
  profileError: string | null
  signIn: () => Promise<void>
  signOut: () => Promise<void>
  refreshProfile: () => Promise<void>
  /** 最近一次更新伺服器暱稱的結果；還沒查過時是 null */
  nameSync: NameSync | null
  /** 立刻向 Discord 查自己的伺服器暱稱並更新，回傳查詢結果 */
  syncName: () => Promise<NameSync | null>
}

const AuthContext = createContext<AuthState | null>(null)

// 這次開頁面是不是剛從 Discord 登入回來
const freshLogin = typeof window !== 'undefined' && window.location.search.includes('code=')
/** 切回頁面時，至少隔這麼久才再查一次伺服器暱稱 */
const NAME_GAP = 60_000

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [guestOpen, setGuestOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [profileError, setProfileError] = useState<string | null>(null)

  const [nameSync, setNameSync] = useState<NameSync | null>(null)
  const profileRef = useRef<Profile | null>(null)
  useEffect(() => {
    profileRef.current = profile
  }, [profile])

  const loadProfile = useCallback(async (userId: string | undefined): Promise<void> => {
    if (!userId) {
      setProfile(null)
      return
    }
    setProfileError(null)
    const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle()
    if (error) {
      setProfile(null)
      setProfileError(`讀取帳號資料失敗：${error.message}（請確認已在 Supabase 執行 supabase/migrations 的 SQL）`)
      return
    }
    if (data) {
      // 先知道有沒有開放再顯示畫面。沒執行 0066 或讀取失敗時當作沒開放
      if ((data as Profile).role === 'guest') {
        const { data: s } = await supabase.from('app_settings').select('guest_features').maybeSingle()
        setGuestOpen(Boolean((s as { guest_features: boolean } | null)?.guest_features))
      }
      setProfile(data as Profile)
      return
    }
    // 找不到 profile：可能是在建立資料表之前就登入過，嘗試補建
    const { data: created, error: rpcError } = await supabase.rpc('ensure_profile')
    if (rpcError || !created) {
      setProfile(null)
      setProfileError(
        `資料庫中沒有你的帳號資料${rpcError ? `（${rpcError.message}）` : ''}。請在 Supabase 執行 supabase/migrations/0003_ensure_profile.sql 後重試。`,
      )
      return
    }
    setProfile(created as Profile)
  }, [])

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session)
      await loadProfile(data.session?.user.id)
      setLoading(false)
      // 登入完成後把網址上的 ?code= 清掉
      if (window.location.search.includes('code=')) {
        window.history.replaceState(null, '', window.location.pathname + window.location.hash)
      }
    })
    const { data: sub } = supabase.auth.onAuthStateChange((event, newSession) => {
      setSession(newSession)
      // 不在回呼內直接 await Supabase 查詢，避免鎖死
      setTimeout(async () => {
        await loadProfile(newSession?.user.id)
        // 剛登入時帶有 Discord 授權，順便同步「夜城」伺服器暱稱
        if (event === 'SIGNED_IN' && newSession?.provider_token) {
          if (await syncGuildMember(newSession, freshLogin)) await loadProfile(newSession.user.id)
        }
      }, 0)
    })
    return () => sub.subscription.unsubscribe()
  }, [loadProfile])

  const syncName = useCallback(async () => {
    const current = profileRef.current
    if (!current) return null
    const result = await refreshOwnMember(current)
    // 查詢期間登出或換了帳號就不套用
    if (profileRef.current?.id !== current.id) return null
    setNameSync(result)
    if (result.profile) setProfile(result.profile)
    return result
  }, [])

  // 開啟頁面時，以及之後每次切回這個頁面時，在背景更新伺服器暱稱
  const profileId = profile?.id
  useEffect(() => {
    if (!profileId) return
    let last = 0
    const check = () => {
      if (document.hidden || Date.now() - last < NAME_GAP) return
      last = Date.now()
      void syncName()
    }
    // 延後一拍，避免開發模式的重複掛載查兩次
    const timer = setTimeout(check, 0)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [profileId, syncName])

  const signIn = async () => {
    await supabase.auth.signInWithOAuth({
      provider: 'discord',
      options: {
        redirectTo: window.location.origin + window.location.pathname,
        // guilds.members.read：讀取自己在夜城伺服器的暱稱與頭像
        scopes: 'identify email guilds.members.read',
      },
    })
  }

  const signOut = async () => {
    await supabase.auth.signOut()
    setProfile(null)
    setNameSync(null)
  }

  const refreshProfile = () => loadProfile(session?.user.id)
  const guestLimited = profile?.role === 'guest' && !guestOpen

  return (
    <AuthContext.Provider value={{ session, profile, guestLimited, loading, profileError, signIn, signOut, refreshProfile, nameSync, syncName }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
