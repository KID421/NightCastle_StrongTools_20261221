import { Fragment, useState } from 'react'
import { payInfoRows } from '../lib/registration'
import type { PayInfo } from '../lib/supabase'

/** ATM 虛擬帳號／超商代碼的繳費資訊，帳號與代碼可以複製 */
export default function PayInfoList({ info }: { info: PayInfo }) {
  const [copied, setCopied] = useState(false)
  const copy = (v: string) =>
    navigator.clipboard.writeText(v).then(
      () => setCopied(true),
      () => undefined,
    )
  return (
    <>
      <dl>
        {payInfoRows(info).map(([k, v]) => {
          const code = k === '虛擬帳號' || k === '繳費代碼'
          return (
            <Fragment key={k}>
              <dt>{k}</dt>
              <dd>
                {code ? <strong className="mono">{v}</strong> : v}
                {code && (
                  <button type="button" className="link-button small-text" onClick={() => copy(v)}>
                    {copied ? '已複製' : '複製'}
                  </button>
                )}
              </dd>
            </Fragment>
          )
        })}
      </dl>
      {info.PaymentNo && (
        <p className="muted small-text">到 7-11 ibon、全家 FamiPort、萊爾富 Life-ET 或 OK 超商機台輸入代碼列印繳費單。</p>
      )}
    </>
  )
}
