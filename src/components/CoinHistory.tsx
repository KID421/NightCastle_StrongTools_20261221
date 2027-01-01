import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { coinText, signedCoin, type CoinEntry } from '../lib/coins'
import MentionText from './MentionText'

const PAGE = 10

/** 夜幣明細；refresh 改變時重新載入 */
export default function CoinHistory({ userId, refresh }: { userId: string; refresh: number | null }) {
  const [rows, setRows] = useState<CoinEntry[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [limit, setLimit] = useState(PAGE)

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('coin_ledger')
      .select('*')
      .eq('user_id', userId)
      .order('id', { ascending: false })
      .limit(limit + 1)
    setError(error ? error.message : null)
    if (!error) setRows(data as CoinEntry[])
  }, [userId, limit])

  useEffect(() => {
    void load()
  }, [load, refresh])

  if (error) return <p className="error small-text">讀取夜幣明細失敗：{error}</p>
  if (!rows) return <div className="skeleton" style={{ height: 80 }} />
  if (!rows.length) return <div className="empty-state small">還沒有夜幣紀錄</div>

  return (
    <>
      <ul className="txn-list">
        {rows.slice(0, limit).map((r) => (
          <li key={r.id}>
            <div className="coin-entry">
              <MentionText inline text={r.note || (r.amount > 0 ? '管理員發放' : '管理員扣除')} onTagClick={null} />
              <small className="muted">
                {new Date(r.created_at).toLocaleString('zh-TW', { dateStyle: 'medium', timeStyle: 'short' })}
              </small>
            </div>
            <div className="coin-entry end">
              <span className={r.amount > 0 ? 'pos' : 'neg'}>{signedCoin(r.amount)}</span>
              <small className="muted">餘額 {coinText(r.balance_after)}</small>
            </div>
          </li>
        ))}
      </ul>
      {rows.length > limit && (
        <button type="button" className="ghost small" onClick={() => setLimit((n) => n + PAGE * 2)}>
          看更多
        </button>
      )}
    </>
  )
}
