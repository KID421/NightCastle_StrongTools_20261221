import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const isConfigured = Boolean(url && anonKey)

// 使用 PKCE 流程：登入回來時參數放在 ?code=，不會和 HashRouter 的 # 衝突
export const supabase = createClient(url ?? 'http://localhost', anonKey ?? 'missing', {
  auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true },
})

export type Role = 'pending' | 'member' | 'admin'

export interface Profile {
  id: string
  display_name: string | null
  avatar_url: string | null
  discord_id: string | null
  role: Role
  created_at: string
}
