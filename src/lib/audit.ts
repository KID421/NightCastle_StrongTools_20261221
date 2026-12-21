import type { Account, AuditEntry, Profile } from './supabase'
import { accountKinds } from './finance'

type Row = Record<string, unknown>

export const auditTables: Record<AuditEntry['table_name'], string> = {
  transactions: '收支',
  accounts: '帳戶',
  reimbursements: '還款',
  account_transfers: '帳戶轉帳',
}

export const auditActions: Record<AuditEntry['action'], { label: string; tone: string }> = {
  insert: { label: '新增', tone: 'pos' },
  update: { label: '修改', tone: 'warn' },
  delete: { label: '刪除', tone: 'neg' },
}

const fieldLabels: Record<string, string> = {
  amount: '金額',
  kind: '收支',
  category: '類別',
  note: '備註',
  occurred_on: '日期',
  account_id: '帳戶',
  paid_by: '代墊者',
  reimbursement_id: '還款狀態',
  project: '活動',
  payment_method: '付款方式',
  attachments: '圖片',
  name: '名稱',
  opening_balance: '開帳餘額',
  archived: '封存',
  sort: '排序',
  member_id: '成員',
  paid_on: '還款日',
  from_account: '轉出帳戶',
  to_account: '轉入帳戶',
  moved_on: '轉帳日',
}

// 不顯示的技術欄位（project_id 由 project 名稱代表）
const hidden = new Set(['id', 'project_id', 'created_by', 'created_at', 'updated_at'])

export interface AuditContext {
  accounts: Account[]
  members: Profile[]
}

const money = (v: unknown) => `NT$ ${Number(v ?? 0).toLocaleString('zh-TW')}`

function fmt(field: string, v: unknown, table: string, ctx: AuditContext): string {
  if (v === null || v === undefined || v === '') return '（空白）'
  switch (field) {
    case 'amount':
    case 'opening_balance':
      return money(v)
    case 'account_id':
    case 'from_account':
    case 'to_account':
      return ctx.accounts.find((a) => a.id === v)?.name ?? '已刪除的帳戶'
    case 'paid_by':
    case 'member_id':
      return ctx.members.find((m) => m.id === v)?.display_name ?? '未知成員'
    case 'reimbursement_id':
      return '已還款'
    case 'attachments':
      return `${(v as unknown[]).length} 張`
    case 'archived':
      return v ? '是' : '否'
    case 'kind':
      return table === 'accounts' ? (accountKinds[v as string] ?? String(v)) : v === 'income' ? '收入' : '支出'
    default:
      return String(v)
  }
}

/** 一筆紀錄的簡短描述，例如：支出「餐飲」NT$ 1,850 */
export function describeRecord(e: AuditEntry, ctx: AuditContext) {
  const r = (e.new_data ?? e.old_data ?? {}) as Row
  switch (e.table_name) {
    case 'transactions':
      return `${r.kind === 'income' ? '收入' : '支出'}「${r.category}」${money(r.amount)}${r.project ? `（${r.project}）` : ''}`
    case 'accounts':
      return `帳戶「${r.name}」`
    case 'reimbursements':
      return `還款給 ${fmt('member_id', r.member_id, '', ctx)} ${money(r.amount)}`
    case 'account_transfers':
      return `${fmt('account_id', r.from_account, '', ctx)} → ${fmt('account_id', r.to_account, '', ctx)} ${money(r.amount)}`
  }
}

/** 修改了哪些欄位：[欄位, 舊值, 新值] */
export function describeChanges(e: AuditEntry, ctx: AuditContext) {
  if (e.action !== 'update') return []
  const o = (e.old_data ?? {}) as Row
  const n = (e.new_data ?? {}) as Row
  return e.changed
    .filter((f) => !hidden.has(f))
    .map((f) => {
      if (f === 'reimbursement_id')
        return { field: '還款狀態', from: o[f] ? '已還款' : '待還款', to: n[f] ? '已還款' : '待還款' }
      return {
        field: fieldLabels[f] ?? f,
        from: fmt(f, o[f], e.table_name, ctx),
        to: fmt(f, n[f], e.table_name, ctx),
      }
    })
}
