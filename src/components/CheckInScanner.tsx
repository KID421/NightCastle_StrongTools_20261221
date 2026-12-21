import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, AlertTriangle, XCircle, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { tokenFrom } from '../lib/registration'

type Result = { tone: 'ok' | 'warn' | 'bad'; title: string; sub?: string }

/** 用手機相機掃描票券 QR Code 辦理報到 */
export default function CheckInScanner({
  projectId,
  onClose,
  onDone,
}: {
  projectId: string
  onClose: () => void
  onDone: () => void
}) {
  const video = useRef<HTMLVideoElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [result, setResult] = useState<Result | null>(null)
  const [camError, setCamError] = useState<string | null>(null)
  const busy = useRef(false)
  const last = useRef<{ token: string; at: number } | null>(null)

  useEffect(() => {
    let stream: MediaStream | null = null
    let raf = 0
    let stopped = false
    let jsQR: typeof import('jsqr').default | null = null

    const handle = async (text: string) => {
      const token = tokenFrom(text)
      if (!token) return
      // 同一張票 4 秒內不重複處理
      if (last.current && last.current.token === token && Date.now() - last.current.at < 4000) return
      last.current = { token, at: Date.now() }
      busy.current = true
      navigator.vibrate?.(60)
      const { data, error } = await supabase.rpc('check_in', { p_token: token })
      if (error) setResult({ tone: 'bad', title: '無法報到', sub: error.message })
      else {
        const r = data as { name: string; ticket: string; already: boolean; project_id: string; at?: string }
        if (r.project_id !== projectId) setResult({ tone: 'warn', title: `${r.name}：不是這場活動的票`, sub: r.ticket })
        else if (r.already)
          setResult({
            tone: 'warn',
            title: `${r.name} 已經報到過`,
            sub: `${r.ticket} · ${r.at ? new Date(r.at).toLocaleTimeString('zh-TW', { hour12: false }) : ''}`,
          })
        else setResult({ tone: 'ok', title: `${r.name} 報到成功`, sub: r.ticket })
        onDone()
      }
      setTimeout(() => {
        busy.current = false
      }, 1500)
    }

    const tick = () => {
      if (stopped) return
      const v = video.current
      const c = canvas.current
      if (v && c && jsQR && v.readyState >= 2 && !busy.current) {
        const w = 480
        const h = Math.round((v.videoHeight / v.videoWidth) * w) || 360
        c.width = w
        c.height = h
        const ctx = c.getContext('2d', { willReadFrequently: true })!
        ctx.drawImage(v, 0, 0, w, h)
        const code = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' })
        if (code?.data) void handle(code.data)
      }
      raf = requestAnimationFrame(tick)
    }

    ;(async () => {
      try {
        jsQR = (await import('jsqr')).default
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
        if (stopped) return stream.getTracks().forEach((t) => t.stop())
        if (video.current) {
          video.current.srcObject = stream
          await video.current.play()
        }
        raf = requestAnimationFrame(tick)
      } catch (e) {
        setCamError(
          (e as Error).name === 'NotAllowedError'
            ? '沒有相機權限。請在瀏覽器設定允許使用相機，或改用名單上的「報到」按鈕。'
            : `無法開啟相機：${(e as Error).message}`,
        )
      }
    })()

    return () => {
      stopped = true
      cancelAnimationFrame(raf)
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [projectId, onDone])

  return (
    <div className="scanner">
      <div className="scanner-top">
        <strong>掃描票券 QR Code</strong>
        <button className="icon-btn" aria-label="關閉" onClick={onClose}>
          <X size={20} />
        </button>
      </div>
      <div className="scanner-view">
        <video ref={video} playsInline muted />
        <div className="scanner-frame" />
        {camError && <p className="scanner-error">{camError}</p>}
      </div>
      <canvas ref={canvas} hidden />
      <div className={`scanner-result ${result?.tone ?? ''}`}>
        {result ? (
          <>
            {result.tone === 'ok' ? (
              <CheckCircle2 size={28} />
            ) : result.tone === 'warn' ? (
              <AlertTriangle size={28} />
            ) : (
              <XCircle size={28} />
            )}
            <div>
              <strong>{result.title}</strong>
              {result.sub && <small>{result.sub}</small>}
            </div>
          </>
        ) : (
          <span className="muted">把 QR Code 對準框內</span>
        )}
      </div>
    </div>
  )
}
