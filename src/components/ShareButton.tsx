import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Copy, Link2, Share2, Smartphone } from 'lucide-react'
import BrandIcon from './BrandIcon'
import { shareTargets } from '../lib/share'
import { useUI } from '../lib/ui'

interface ShareInfo {
  title: string
  text: string
  url: string
}

/** 活動的「分享」按鈕：手機的分享選單、LINE、Facebook、Threads、複製與 QR Code */
export default function ShareButton({ className = 'ghost', ...info }: ShareInfo & { className?: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        <Share2 size={15} /> 分享
      </button>
      {/* 放到 body，避免被外層的版面設定影響 */}
      {open && createPortal(<ShareDialog {...info} onClose={() => setOpen(false)} />, document.body)}
    </>
  )
}

function ShareDialog({ title, text, url, onClose }: ShareInfo & { onClose: () => void }) {
  const { toast } = useUI()
  const [qr, setQr] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    // 打開分享視窗才載入 QR Code 產生器
    void import('qrcode')
      .then((m) => m.default.toDataURL(url, { margin: 1, width: 480, errorCorrectionLevel: 'M' }))
      .then((d) => alive && setQr(d))
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [url])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const copy = async (value: string, done: string) => {
    try {
      await navigator.clipboard.writeText(value)
      toast(done)
    } catch {
      toast('瀏覽器不允許複製，請長按上面的網址複製', 'error')
    }
  }

  const native = async () => {
    try {
      await navigator.share({ title, text, url })
      onClose()
    } catch (e) {
      // 自己關掉分享選單不算錯誤
      if ((e as Error).name !== 'AbortError') toast('無法打開分享選單，請改用下面的方式', 'error')
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        className="modal share-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="分享活動"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <h3>分享活動</h3>
        <p className="share-text">{text}</p>
        <input readOnly value={url} aria-label="活動連結" onFocus={(e) => e.target.select()} />
        {'share' in navigator && (
          <button type="button" onClick={() => void native()}>
            <Smartphone size={16} /> 選擇要分享的 App
          </button>
        )}
        <div className="share-targets">
          {shareTargets(text, url).map((t) => (
            <a key={t.id} className="button-like" href={t.href} target="_blank" rel="noreferrer noopener">
              <BrandIcon name={t.id} /> {t.label}
            </a>
          ))}
        </div>
        <div className="share-copy">
          <button type="button" className="ghost" onClick={() => void copy(url, '已複製連結')}>
            <Link2 size={15} /> 複製連結
          </button>
          <button type="button" className="ghost" onClick={() => void copy(`${text}\n${url}`, '已複製活動訊息和連結')}>
            <Copy size={15} /> 複製訊息
          </button>
        </div>
        {qr && (
          <div className="share-qr">
            <img src={qr} alt="活動連結的 QR Code" />
            <small className="muted">用手機掃描就能打開活動頁</small>
          </div>
        )}
        <div className="modal-actions">
          <span className="grow" />
          <button type="button" className="ghost" onClick={onClose}>
            關閉
          </button>
        </div>
      </div>
    </div>
  )
}
