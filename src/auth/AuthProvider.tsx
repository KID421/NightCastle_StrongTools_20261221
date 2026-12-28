import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase, type Profile } from '../lib/supabase'
import { refreshOwnMember, syncGuildMember } from '../lib/discord'

interface AuthState {
  session: Session | null
  profile: Profile | null
  loading: boolean
  profileError: string | null
  signIn: () => Promise<void>
  signOut: () => Promise<void>
  refreshProfile: () => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)

// 這次開頁面是不是剛從 Discord 登入回來
const freshLogin = typeof window !== 'undefined' && window.location.search.includes('code=')
// 每次開啟頁面只更新一次伺服器暱稱
let refreshedOnOpen = false

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const [profileError, setProfileError] = useState<string | null>(null)

  const loadProfile = useCallback(async (userId: string | undefined): Promise<Profile | null> => {
    if (!userId) {
      setProfile(null)
      return null
    }
    setProfileError(null)
    const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle()
    if (error) {
      setProfile(null)
      setProfileError(`讀取帳號資料失敗：${error.message}（請確認已在 Supabase 執行 supabase/migrations 的 SQL）`)
      return null
    }
    if (data) {
      setProfile(data as Profile)
      return data as Profile
    }
    // 找不到 profile：可能是在建立資料表之前就登入過，嘗試補建
    const { data: created, error: rpcError } = await supabase.rpc('ensure_profile')
    if (rpcError || !created) {
      setProfile(null)
      setProfileError(
        `資料庫中沒有你的帳號資料${rpcError ? `（${rpcError.message}）` : ''}。請在 Supabase 執行 supabase/migrations/0003_ensure_profile.sql 後重試。`,
      )
      return null
    }
    setProfile(created as Profile)
    return created as Profile
  }, [])

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session)
      const loaded = await loadProfile(data.session?.user.id)
      setLoading(false)
      // 登入完成後把網址上的 ?code= 清掉
      if (window.location.search.includes('code=')) {
        window.history.replaceState(null, '', window.location.pathname + window.location.hash)
      }
      // 每次開啟頁面都在背景更新伺服器暱稱；剛登入的那次由下面的登入同步處理
      if (loaded && !freshLogin && !refreshedOnOpen) {
        refreshedOnOpen = true
        if (await refreshOwnMember(loaded)) await loadProfile(loaded.id)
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
  }

  const refreshProfile = async () => {
    await loadProfile(session?.user.id)
  }

  return (
    <AuthContext.Provider value={{ session, profile, loading, profileError, signIn, signOut, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
