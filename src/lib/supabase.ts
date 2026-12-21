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
  project_id: string | null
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
  project_id: string | null
  created_by: string
}

export interface Transaction {
  id: string
  occurred_on: string
  kind: 'income' | 'expense'
  amount: number
  category: string
  project: string | null
  project_id: string | null
  note: string | null
  payment_method: string | null
  account_id: string | null
  paid_by: string | null
  reimbursement_id: string | null
  attachments: string[]
  created_by: string
  created_at: string
}

export type AccountKind = 'bank' | 'cash' | 'ewallet' | 'other'

export interface Account {
  id: string
  name: string
  kind: AccountKind
  opening_balance: number
  archived: boolean
  sort: number
  created_at: string
}

export interface Reimbursement {
  id: string
  member_id: string
  account_id: string
  amount: number
  paid_on: string
  note: string | null
  created_by: string
  created_at: string
}

export interface AccountTransfer {
  id: string
  from_account: string
  to_account: string
  amount: number
  moved_on: string
  note: string | null
  created_by: string
  created_at: string
}

export type ProjectStatus = 'planning' | 'active' | 'done' | 'archived'

export interface Project {
  id: string
  name: string
  status: ProjectStatus
  starts_on: string | null
  ends_on: string | null
  location: string | null
  description: string | null
  color: string
  budget: number
  lead_id: string | null
  created_by: string | null
  created_at: string
}

export interface BudgetLine {
  id: string
  project_id: string
  category: string
  amount: number
  sort: number
}
