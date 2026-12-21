import { lazy, Suspense } from 'react'
import type { MentionFieldProps } from './MentionField'

// 編輯器套件比較大，用到時才載入
const MentionField = lazy(() => import('./MentionField'))

/** 支援 @ 標記夥伴、# 標籤的說明欄位（載入中先顯示一般輸入框） */
export default function MentionTextarea(props: MentionFieldProps) {
  return (
    <Suspense
      fallback={
        <div className={`mention-field ${props.className ?? ''}`}>
          <div className="mention-field-input loading" style={{ minHeight: `${(props.rows ?? 4) * 1.55}em` }}>
            {props.value || <span className="muted">{props.placeholder}</span>}
          </div>
        </div>
      }
    >
      <MentionField {...props} />
    </Suspense>
  )
}
