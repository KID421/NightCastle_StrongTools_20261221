import type { InvoiceInfo } from '../lib/supabase'
import { invoiceTypes } from '../lib/registration'

/** 報名頁與票券頁共用的「發票開立方式」欄位 */
export default function InvoiceFields({ value, onChange }: { value: InvoiceInfo; onChange: (v: InvoiceInfo) => void }) {
  const pick = (type: InvoiceInfo['type']) => {
    if (type === 'member') onChange({ type })
    else if (type === 'mobile' || type === 'cdc')
      onChange({ type, carrier: value.type === type ? (value as { carrier: string }).carrier : '' })
    else if (type === 'donate') onChange({ type, love_code: '' })
    else onChange({ type, tax_id: '', title: '', address: '' })
  }
  const hint = invoiceTypes.find((t) => t.value === value.type)?.hint
  return (
    <div className="invoice-fields public-fields">
      <label className="full">
        <span>發票開立方式</span>
        <select value={value.type} onChange={(e) => pick(e.target.value as InvoiceInfo['type'])}>
          {invoiceTypes.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
        {hint && <small className="muted">{hint}</small>}
      </label>
      {(value.type === 'mobile' || value.type === 'cdc') && (
        <label className="full">
          <span>{value.type === 'mobile' ? '手機條碼' : '自然人憑證條碼'} *</span>
          <input
            placeholder={value.type === 'mobile' ? '/ABC1234' : 'AB12345678901234'}
            maxLength={value.type === 'mobile' ? 8 : 16}
            value={value.carrier}
            onChange={(e) => onChange({ ...value, carrier: e.target.value.toUpperCase().trim() })}
          />
        </label>
      )}
      {value.type === 'donate' && (
        <label className="full">
          <span>愛心碼 *</span>
          <input
            inputMode="numeric"
            placeholder="例：168001"
            maxLength={7}
            value={value.love_code}
            onChange={(e) => onChange({ ...value, love_code: e.target.value.replace(/\D/g, '') })}
          />
        </label>
      )}
      {value.type === 'company' && (
        <>
          <label>
            <span>統一編號 *</span>
            <input
              inputMode="numeric"
              maxLength={8}
              value={value.tax_id}
              onChange={(e) => onChange({ ...value, tax_id: e.target.value.replace(/\D/g, '') })}
            />
          </label>
          <label>
            <span>公司抬頭 *</span>
            <input maxLength={60} value={value.title} onChange={(e) => onChange({ ...value, title: e.target.value })} />
          </label>
          <label className="full">
            <span>發票寄送地址 *</span>
            <input
              maxLength={100}
              value={value.address}
              onChange={(e) => onChange({ ...value, address: e.target.value })}
            />
          </label>
        </>
      )}
    </div>
  )
}
