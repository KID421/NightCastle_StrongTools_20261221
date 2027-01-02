import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const supabaseUrl = url ?? ''
export const supabaseAnonKey = anonKey ?? ''

export const isConfigured = Boolean(url && anonKey)

// 使用 PKCE 流程：登入回來時參數放在 ?code=，不會和 HashRouter 的 # 衝突
export const supabase = createClient(url ?? 'http://localhost', anonKey ?? 'missing', {
  auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true },
})

export type Role = 'pending' | 'guest' | 'member' | 'admin'

/** 夥伴以上（內部工具） */
export const isStaff = (role: Role | undefined | null) => role === 'member' || role === 'admin'

export interface Profile {
  id: string
  display_name: string | null
  avatar_url: string | null
  discord_id: string | null
  role: Role
  created_at: string
  /** 上次同步伺服器暱稱的時間（0014） */
  guild_synced_at?: string | null
  /** 夜城名片的頭銜（0088） */
  card_title?: string | null
  /** 管理員把頭像換成預設圖（0096）；這時 avatar_url 一定是空的 */
  avatar_hidden?: boolean
}

export type TodoStatus = 'todo' | 'doing' | 'done'

export interface Todo {
  id: string
  title: string
  description: string | null
  status: TodoStatus
  assignee_id: string | null
  /** 所有負責人，第一位＝assignee_id（0013） */
  assignee_ids?: string[]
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

/** 從夜城 Discord 同步的活動（0035），只能在 Discord 修改 */
export interface DiscordEvent {
  id: string
  name: string
  description: string | null
  starts_at: string
  ends_at: string | null
  status: 'scheduled' | 'active' | 'completed'
  kind: 'stage' | 'voice' | 'external'
  location: string | null
  cover: string | null
  url: string
  interested: number
  recurring: boolean
  private: boolean
  hidden: boolean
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
  /** 開始與結束時間，顯示在票券上（0073） */
  starts_time?: string | null
  ends_time?: string | null
  location: string | null
  /** 活動圖片，依顯示順序（0075）；路徑規則見 lib/eventPhotos.ts */
  photos?: string[]
  /** 地圖連結（0063） */
  location_url?: string | null
  description: string | null
  color: string
  budget: number
  lead_id: string | null
  /** 所有負責人，第一位＝lead_id（0013） */
  lead_ids?: string[]
  created_by: string | null
  created_at: string
  reg_enabled: boolean
  reg_slug: string | null
  reg_intro: string | null
  reg_deadline: string | null
  reg_account_id: string | null
  /** 報名強化（0017） */
  reg_waitlist?: boolean
  /** 免登入報名，預設關閉（0101） */
  reg_open?: boolean
  reg_questions?: RegQuestion[]
  reg_refund_policy?: string | null
  /** ATM／超商付款（0022） */
  reg_offline_pay?: boolean
  reg_offline_days?: number
  /** 收款方式與匯款帳戶（0057） */
  reg_pay_method?: 'ecpay' | 'transfer'
  reg_transfer_info?: string | null
  /** 報名後顯示的重要資訊（0064） */
  reg_notice?: string | null
  /** 邀請訊息，空白＝預設文字（0081） */
  invite_message?: string | null
  /** 點餐：開放、截止、說明、報名費可折抵餐費（0084） */
  meal_open?: boolean
  meal_deadline?: string | null
  meal_note?: string | null
  meal_offset?: boolean
  /** 每人餐點低消，只提醒（0090） */
  meal_min?: number | null
  /** @ 與 #（0016） */
  tags?: string[]
  mentions?: string[]
  /** Game Jam（0018） */
  jam_enabled?: boolean
  jam_theme?: string | null
  jam_starts_at?: string | null
  jam_ends_at?: string | null
  jam_criteria?: string[]
  jam_voting_open?: boolean
  jam_theme_revealed?: boolean
  jam_judging_open?: boolean
  jam_results_public?: boolean
  /** 公開官網（0019） */
  is_public?: boolean
  public_summary?: string | null
  cover?: string | null
}

export interface RegQuestion {
  id: string
  label: string
  type: 'text' | 'textarea' | 'select'
  options?: string[]
  required?: boolean
}

export interface ProjectPost {
  id: string
  /** 空值＝最新消息 */
  project_id: string | null
  pinned?: boolean
  tags?: string[]
  mentions?: string[]
  title: string
  body: string
  photos: string[]
  cover: string | null
  /** 公開到官網（0019） */
  is_public?: boolean
  happened_on: string
  author_id: string | null
  created_at: string
  updated_at: string
}

export interface BudgetLine {
  id: string
  project_id: string
  category: string
  amount: number
  sort: number
}

export interface TicketType {
  id: string
  project_id: string
  name: string
  price: number
  capacity: number | null
  description: string | null
  active: boolean
  sort: number
  sale_starts_at?: string | null
  sale_ends_at?: string | null
}

export type RegStatus = 'pending' | 'paid' | 'free' | 'cancelled' | 'refunded' | 'waitlist'

export interface Registration {
  id: string
  project_id: string
  ticket_type_id: string | null
  ticket_name: string
  name: string
  email: string
  phone: string | null
  discord: string | null
  note: string | null
  amount: number
  status: RegStatus
  trade_no: string | null
  paid_at: string | null
  payment: Record<string, string> | null
  txn_id: string | null
  ticket_token: string
  checked_in_at: string | null
  checked_in_by: string | null
  created_at: string
  /** 登入後報名的人（0038） */
  user_id?: string | null
  /** 0017 */
  answers?: Record<string, string>
  discount_code?: string | null
  discount_amount?: number
  hold_until?: string | null
  refund_amount?: number | null
  refunded_at?: string | null
  refund_note?: string | null
  /** 0022 */
  invoice?: InvoiceInfo | null
  pay_info?: PayInfo | null
  refund_method?: RefundMethod | null
  refund_status?: 'pending' | 'done' | null
  refund_bank?: string | null
  refund_done_at?: string | null
  /** 銀行轉帳（0057） */
  pay_via?: 'ecpay' | 'transfer'
  transfer_last5?: string | null
  transfer_reported_at?: string | null
  /** 夥伴核對時上傳的匯款紀錄，存在私人 bucket receipts（0078） */
  transfer_proofs?: string[]
  /** 夥伴寫的內部備註（0079），格式見 lib/mentions.ts；報名者自己填的是 note */
  staff_note?: string
  /** 沒有 Discord 帳號的報名：guest＝夥伴給的連結、open＝免登入報名（0101） */
  reg_via?: 'guest' | 'open' | null
}

export type RefundMethod = 'card' | 'transfer' | 'cash' | 'other'

/** 報名者選的發票類型（0022） */
export type InvoiceInfo =
  | { type: 'member' }
  | { type: 'mobile' | 'cdc'; carrier: string }
  | { type: 'donate'; love_code: string }
  | { type: 'company'; tax_id: string; title: string; address: string }

/** ATM 虛擬帳號／超商代碼（綠界取號通知） */
export interface PayInfo {
  PaymentType?: string
  TradeAmt?: string
  BankCode?: string
  vAccount?: string
  PaymentNo?: string
  ExpireDate?: string
}

export interface Invoice {
  id: string
  registration_id: string | null
  project_id: string | null
  relate_number: string
  amount: number
  buyer: InvoiceInfo
  status: 'pending' | 'issued' | 'failed' | 'void'
  invoice_no: string | null
  invoice_date: string | null
  random_number: string | null
  allowance_total: number
  allowances: { no: string | null; amount: number; date: string; remain: number }[]
  void_reason: string | null
  voided_at: string | null
  error: string | null
  stage: boolean
  created_at: string
  updated_at: string
}

export interface DiscountCode {
  id: string
  project_id: string
  code: string
  kind: 'amount' | 'percent'
  value: number
  max_uses: number | null
  ticket_ids: string[]
  expires_at: string | null
  active: boolean
  note: string | null
  created_at: string
}

export interface AppNotification {
  id: number
  user_id: string
  kind: string
  title: string
  body: string | null
  path: string | null
  actor_id: string | null
  read_at: string | null
  created_at: string
}

export interface JamTheme {
  id: string
  project_id: string
  title: string
  created_by: string | null
  created_at: string
}

export interface JamTeam {
  id: string
  project_id: string
  name: string
  member_ids: string[]
  guests: string | null
  game_title: string | null
  description: string | null
  play_url: string | null
  repo_url: string | null
  video_url: string | null
  cover: string | null
  submitted_at: string | null
  created_by: string | null
  created_at: string
}

export interface JamScore {
  team_id: string
  judge_id: string
  scores: Record<string, number>
  comment: string | null
  updated_at: string
}

export type EquipmentStatus = 'available' | 'maintenance' | 'retired'

export interface Equipment {
  id: string
  name: string
  category: string
  code: string | null
  location: string | null
  keeper_id: string | null
  notes: string | null
  photo: string | null
  status: EquipmentStatus
  created_by: string | null
  created_at: string
}

export type LoanStatus = 'reserved' | 'out' | 'returned' | 'cancelled'

export interface EquipmentLoan {
  id: string
  equipment_id: string
  borrower_id: string
  project_id: string | null
  purpose: string | null
  starts_on: string
  due_on: string
  status: LoanStatus
  out_at: string | null
  returned_at: string | null
  return_note: string | null
  handled_by: string | null
  created_by: string | null
  created_at: string
}

export interface AuditEntry {
  id: number
  /** 名稱對照見 lib/audit.ts 的 auditTables */
  table_name: string
  record_id: string | null
  action: 'insert' | 'update' | 'delete'
  actor: string | null
  at: string
  changed: string[]
  old_data: Record<string, unknown> | null
  new_data: Record<string, unknown> | null
  /** 當時的名稱（0027） */
  label?: string | null
}
