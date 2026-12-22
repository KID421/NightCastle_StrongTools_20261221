import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import { useRealtime } from './realtime'

export interface CoinEntry {
  id: number
  user_id: string
  amount: number
  balance_after: number
  /** base：身份預設；adjust：管理員增減；checkin、quest：簽到與任務；shop：商店兌換；refund：取消兌換退回（0039） */
  kind: string
  note: string | null
  actor_id: string | null
  created_at: string
}

export const coinText = (n: number) => n.toLocaleString('zh-TW')
export const signedCoin = (n: number) => `${n > 0 ? '+' : '−'}${coinText(Math.abs(n))}`

/** 某個人的夜幣餘額，有異動會即時更新。null＝載入中或尚未執行 0028 */
export function useCoinBalance(userId: string | undefined) {
  const [balance, setBalance] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!userId) return
    const { data, error } = await supabase.from('coin_wallets').select('balance').eq('user_id', userId).maybeSingle()
    setError(error ? error.message : null)
    setBalance(error ? null : ((data as { balance: number } | null)?.balance ?? 0))
  }, [userId])

  useEffect(() => {
    void load()
  }, [load])
  useRealtime('coin_wallets', load)

  return { balance, error }
}
