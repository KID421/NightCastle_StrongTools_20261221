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

export type TodoStatus = 'todo' | 'doing' | 'done'

export interface Todo {
  id: string
  title: string
  description: string | null
  status: TodoStatus
  assignee_id: string | null
  due_date: string | null
  position: number
  priority: number
  created_by: string
  created_at: string
}

export interface CalendarEvent {
  id: string
  title: string
  description: string | null
  location: string | null
  starts_at: string
  ends_at: string | null
  all_day: boolean
  color: string
  created_by: string
}

export interface Transaction {
  id: string
  occurred_on: string
  kind: 'income' | 'expense'
  amount: number
  category: string
  project: string | null
  note: string | null
  payment_method: string | null
  created_by: string
  created_at: string
}
