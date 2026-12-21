import { useEffect, useState } from 'react'
import { Receipt } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useUI } from '../../lib/ui'

/** 電子發票：付款成功時用白弋有限公司的綠界電子發票帳號自動開立 */
export default function InvoiceSettings() {
  const { toast } = useUI()
  const [on, setOn] = useState<boolean | null>(null)

  useEffect(() => {
    supabase
      .from('app_settings')
      .select('invoice_enabled')
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) return toast(`讀取發票設定失敗：${error.message}（請先執行 0022 的 SQL）`, 'error')
        setOn((data as { invoice_enabled: boolean } | null)?.invoice_enabled ?? true)
      })
  }, [toast])

  const toggle = async (v: boolean) => {
    setOn(v)
    const { error } = await supabase
      .from('app_settings')
      .update({ invoice_enabled: v, updated_at: new Date().toISOString() })
      .eq('id', true)
    if (error) {
      setOn(!v)
      return toast(error.message, 'error')
    }
    toast(v ? '付款成功後會自動開立電子發票' : '已停用自動開立電子發票')
  }

  return (
    <div className="panel settings-block">
      <div className="settings-row">
        <span className="settings-icon">
          <Receipt size={18} />
        </span>
        <div className="settings-text">
          <strong>自動開立電子發票</strong>
          <small className="muted">
            報名付款成功時，用綠界電子發票自動開立給報名者；退費時可以作廢或開折讓單。報名頁會讓報名者選載具、捐贈或統編。
          </small>
        </div>
        <label className="switch">
          <input
            type="checkbox"
            checked={on ?? false}
            disabled={on === null}
            onChange={(e) => toggle(e.target.checked)}
          />
          <span />
        </label>
      </div>
      <details className="howto">
        <summary>正式開立前要做什麼？</summary>
        <ol>
          <li>白弋有限公司在綠界申請「電子發票」服務（和金流是不同的服務，要另外開通）。</li>
          <li>綠界廠商後台 → 系統開發管理 → 系統介接設定，複製電子發票的 MerchantID、HashKey、HashIV。</li>
          <li>
            Supabase → Edge Functions → Secrets 新增
            ECPAY_INVOICE_MERCHANT_ID、ECPAY_INVOICE_HASH_KEY、ECPAY_INVOICE_HASH_IV，並把 ECPAY_INVOICE_STAGE 設為 0。
          </li>
        </ol>
        <p className="muted small-text">沒設定時會用綠界公開的測試帳號開立，不是真的發票，可以放心測試。</p>
      </details>
    </div>
  )
}
