import { useState } from 'react'
import { RefreshCw, X } from 'lucide-react'
import { applyUpdate, useUpdate } from '../lib/update'

/** 手機的新版本提醒。關掉後，同一版在這次開啟期間不再出現 */
export default function UpdateBanner() {
  const latest = useUpdate()
  const [dismissed, setDismissed] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  if (!latest || latest.version === dismissed) return null
  return (
    <div className="update-banner" role="status">
      <RefreshCw size={18} />
      <div className="update-text">
        <strong>有新版本 v{latest.version}</strong>
        <small>{latest.title}</small>
      </div>
      <button
        disabled={busy}
        onClick={() => {
          setBusy(true)
          void applyUpdate()
        }}
      >
        {busy ? '更新中…' : '立即更新'}
      </button>
      <button className="icon-btn" aria-label="稍後再更新" onClick={() => setDismissed(latest.version)}>
        <X size={16} />
      </button>
    </div>
  )
}
