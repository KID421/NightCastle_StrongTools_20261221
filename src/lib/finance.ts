import { useCallback, useEffect, useState } from 'react'
import { supabase, type Account, type AccountTransfer, type Reimbursement, type Transaction } from './supabase'
import { useRealtime } from './realtime'

export const accountKinds: Record<string, string> = {
  bank: '銀行',
  cash: '現金',
  ewallet: '電子支付',
  other: '其他',
}

export interface FinanceData {
  txns: Transaction[]
  accounts: Account[]
  reimbursements: Reimbursement[]
  transfers: AccountTransfer[]
  loaded: boolean
  error: string | null
  reload: () => Promise<void>
}

/** 一次載入記帳相關的所有資料，並訂閱即時更新 */
export function useFinance(): FinanceData {
  const [txns, setTxns] = useState<Transaction[]>([])
  const [accounts, setAccounts] = useState<Account[]>([])
  const [reimbursements, setReimbursements] = useState<Reimbursement[]>([])
  const [transfers, setTransfers] = useState<AccountTransfer[]>([])
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    const [t, a, r, x] = await Promise.all([
      supabase
        .from('transactions')
        .select('*')
        .order('occurred_on', { ascending: false })
        .order('created_at', { ascending: false }),
      supabase.from('accounts').select('*').order('sort').order('created_at'),
      supabase.from('reimbursements').select('*').order('paid_on', { ascending: false }),
      supabase.from('account_transfers').select('*').order('moved_on', { ascending: false }),
    ])
    const err = t.error ?? a.error ?? r.error ?? x.error
    setError(err ? err.message : null)
    if (!t.error) setTxns(t.data as Transaction[])
    if (!a.error) setAccounts(a.data as Account[])
    if (!r.error) setReimbursements(r.data as Reimbursement[])
    if (!x.error) setTransfers(x.data as AccountTransfer[])
    setLoaded(true)
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])
  useRealtime('transactions', reload)
  useRealtime('accounts', reload)
  useRealtime('reimbursements', reload)
  useRealtime('account_transfers', reload)

  return { txns, accounts, reimbursements, transfers, loaded, error, reload }
}

/** 各帳戶目前餘額 */
export function accountBalances(d: Pick<FinanceData, 'txns' | 'accounts' | 'reimbursements' | 'transfers'>) {
  const bal = new Map<string, number>()
  for (const a of d.accounts) bal.set(a.id, a.opening_balance)
  const add = (id: string | null, v: number) => id && bal.has(id) && bal.set(id, bal.get(id)! + v)
  for (const t of d.txns) add(t.account_id, t.kind === 'income' ? t.amount : -t.amount)
  for (const r of d.reimbursements) add(r.account_id, -r.amount)
  for (const x of d.transfers) {
    add(x.from_account, -x.amount)
    add(x.to_account, x.amount)
  }
  return bal
}

/** 尚未還款的代墊，依成員分組 */
export function outstandingByMember(txns: Transaction[]) {
  const m = new Map<string, Transaction[]>()
  for (const t of txns) {
    if (!t.paid_by || t.reimbursement_id) continue
    m.set(t.paid_by, [...(m.get(t.paid_by) ?? []), t])
  }
  return m
}
