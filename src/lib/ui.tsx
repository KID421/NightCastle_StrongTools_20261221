import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react'

type ToastKind = 'success' | 'error' | 'info'
interface Toast {
  id: number
  kind: ToastKind
  text: string
  action?: { label: string; run: () => void }
}
interface ConfirmReq {
  title: string
  body?: string
  danger?: boolean
  okLabel?: string
  resolve: (ok: boolean) => void
}

interface UI {
  toast: (text: string, kind?: ToastKind, action?: Toast['action']) => void
  confirm: (opts: Omit<ConfirmReq, 'resolve'>) => Promise<boolean>
}

const UIContext = createContext<UI | null>(null)

export function UIProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const [confirmReq, setConfirmReq] = useState<ConfirmReq | null>(null)
  const nextId = useRef(1)

  const dismiss = (id: number) => setToasts((t) => t.filter((x) => x.id !== id))

  const toast = useCallback<UI['toast']>((text, kind = 'success', action) => {
    const id = nextId.current++
    setToasts((t) => [...t.slice(-3), { id, kind, text, action }])
    setTimeout(() => dismiss(id), action ? 6000 : 3500)
  }, [])

  const confirm = useCallback<UI['confirm']>(
    (opts) => new Promise<boolean>((resolve) => setConfirmReq({ ...opts, resolve })),
    [],
  )

  const close = (ok: boolean) => {
    confirmReq?.resolve(ok)
    setConfirmReq(null)
  }

  const Icon = { success: CheckCircle2, error: AlertTriangle, info: Info }

  return (
    <UIContext.Provider value={{ toast, confirm }}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => {
          const I = Icon[t.kind]
          return (
            <div key={t.id} className={`toast ${t.kind}`}>
              <I size={16} />
              <span>{t.text}</span>
              {t.action && (
                <button
                  className="toast-action"
                  onClick={() => {
                    t.action!.run()
                    dismiss(t.id)
                  }}
                >
                  {t.action.label}
                </button>
              )}
              <button className="icon-btn" aria-label="關閉" onClick={() => dismiss(t.id)}>
                <X size={14} />
              </button>
            </div>
          )
        })}
      </div>
      {confirmReq && (
        <div className="modal-backdrop" onMouseDown={() => close(false)}>
          <div className="modal confirm" onMouseDown={(e) => e.stopPropagation()}>
            <h3>{confirmReq.title}</h3>
            {confirmReq.body && <p className="muted">{confirmReq.body}</p>}
            <div className="modal-actions">
              <span style={{ flex: 1 }} />
              <button className="ghost" onClick={() => close(false)}>
                取消
              </button>
              <button className={confirmReq.danger ? 'danger-solid' : ''} autoFocus onClick={() => close(true)}>
                {confirmReq.okLabel ?? '確定'}
              </button>
            </div>
          </div>
        </div>
      )}
    </UIContext.Provider>
  )
}

export function useUI() {
  const ctx = useContext(UIContext)
  if (!ctx) throw new Error('useUI must be used inside UIProvider')
  return ctx
}
