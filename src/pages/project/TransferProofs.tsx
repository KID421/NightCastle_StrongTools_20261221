import { useRef, useState } from 'react'
import ReceiptsField from '../../components/ReceiptsField'
import { removeReceipts } from '../../lib/receipts'
import { supabase, type Registration } from '../../lib/supabase'
import { useUI } from '../../lib/ui'

/** 核對報名時上傳匯款紀錄：選好就存，只有夥伴看得到，報名者看不到 */
export default function TransferProofs({
  reg,
  isAdmin,
  onChanged,
}: {
  reg: Registration
  isAdmin: boolean
  onChanged: () => Promise<void> | void
}) {
  const { toast, confirm } = useUI()
  const [paths, setPaths] = useState(reg.transfer_proofs ?? [])
  /** 一次傳多張時，畫面還沒更新就會收到下一張，所以另外記最新的清單 */
  const latest = useRef(paths)
  const show = (next: string[]) => {
    latest.current = next
    setPaths(next)
  }
  /** 一次傳多張時照順序存，避免互相蓋掉 */
  const queue = useRef<Promise<void>>(Promise.resolve())

  if (!reg.transfer_proofs)
    return isAdmin ? <p className="muted small-text">執行 0078 的 SQL 後，這裡可以上傳匯款紀錄。</p> : null

  const store = async (added: string[], removed: string[]) => {
    // 先讀最新的清單再改，其他夥伴剛上傳的才不會不見
    const now = await supabase.from('registrations').select('transfer_proofs').eq('id', reg.id).single()
    if (now.error) throw now.error
    const next = [...((now.data.transfer_proofs as string[]) ?? []).filter((p) => !removed.includes(p)), ...added]
    const { error } = await supabase.from('registrations').update({ transfer_proofs: next }).eq('id', reg.id).select('id').single()
    if (error) throw error
  }

  const change = async (next: string[]) => {
    const added = next.filter((p) => !latest.current.includes(p))
    const removed = latest.current.filter((p) => !next.includes(p))
    if (removed.length) {
      const ok = await confirm({
        title: '移除這張匯款紀錄？',
        body: '圖片會一併刪除，無法復原。',
        danger: true,
        okLabel: '移除',
      })
      if (!ok) return
    }
    show(next)
    queue.current = queue.current.then(async () => {
      try {
        await store(added, removed)
        if (added.length) toast('已儲存匯款紀錄')
        // 清單已經更新，檔案刪不掉也不影響畫面
        await removeReceipts(removed).catch(() => undefined)
      } catch (e) {
        toast(`匯款紀錄沒有存成功：${(e as Error).message}`, 'error')
        show([...latest.current.filter((p) => !added.includes(p)), ...removed])
        await removeReceipts(added).catch(() => undefined)
      }
      await onChanged()
    })
  }

  return (
    <ReceiptsField
      txnId={`registrations/${reg.id}`}
      paths={paths}
      onChange={(next) => void change(next)}
      onUploaded={() => undefined}
      readOnly={false}
      onError={(msg) => toast(msg, 'error')}
      small
      label="匯款紀錄"
      hint="可點擊、拖曳或貼上（Ctrl+V）截圖，選好就會壓縮並儲存。只有夥伴看得到。"
    />
  )
}
