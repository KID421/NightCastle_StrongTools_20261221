import { useCallback, useEffect, useRef, useState } from 'react'
import MentionTextarea from '../../components/MentionTextarea'
import { supabase, type Profile, type Registration } from '../../lib/supabase'
import { useUI } from '../../lib/ui'

const MAX = 2000

/** 夥伴核對報名時寫的內部備註：離開輸入框就儲存，報名者看不到 */
export default function RegNote({
  reg,
  members,
  isAdmin,
  onChanged,
}: {
  reg: Registration
  members: Profile[]
  isAdmin: boolean
  onChanged: () => Promise<void> | void
}) {
  const { toast } = useUI()
  const [text, setText] = useState(reg.staff_note ?? '')
  const [state, setState] = useState<'idle' | 'dirty' | 'saving' | 'saved'>('idle')
  /** 畫面上最新的內容、資料庫裡的內容 */
  const latest = useRef(text)
  const saved = useRef(text)
  /** 照順序存，前一次還沒存完時不會互相蓋掉 */
  const queue = useRef<Promise<void>>(Promise.resolve())

  const save = () => {
    queue.current = queue.current.then(async () => {
      const mine = latest.current.trim()
      if (mine === saved.current.trim()) return setState((s) => (s === 'dirty' ? 'idle' : s))
      if (mine.length > MAX) return toast(`備註最多 ${MAX} 字，還沒有儲存`, 'error')
      setState('saving')
      const now = await supabase.from('registrations').select('staff_note').eq('id', reg.id).single()
      const theirs = (now.data?.staff_note as string | undefined) ?? ''
      // 寫的時候其他夥伴也改了：兩份都留著，不蓋掉對方的
      const merged = !now.error && theirs !== saved.current && theirs !== mine
      const next = merged ? [theirs, mine].filter(Boolean).join('\n') : mine
      const { error } = now.error
        ? now
        : await supabase.from('registrations').update({ staff_note: next }).eq('id', reg.id).select('id').single()
      if (error) {
        setState('dirty')
        return toast(`備註沒有存成功：${error.message}`, 'error')
      }
      saved.current = next
      if (merged) {
        latest.current = next
        setText(next)
        toast('其他夥伴剛剛也改了備註，兩份都保留了')
      }
      setState(latest.current.trim() === next ? 'saved' : 'dirty')
      await onChanged()
    })
  }

  // 按 Esc 等方式直接關掉面板時，還沒存的也要存
  const saveNow = useRef(save)
  saveNow.current = save
  useEffect(() => () => saveNow.current(), [])

  const change = useCallback((t: string) => {
    latest.current = t
    setText(t)
    setState('dirty')
  }, [])

  if (reg.staff_note === undefined)
    return isAdmin ? <p className="muted small-text">執行 0079 的 SQL 後，這裡可以寫備註。</p> : null

  return (
    <div className="reg-staff-note">
      <span className="prop-label">夥伴備註</span>
      <MentionTextarea
        value={text}
        members={members}
        rows={3}
        placeholder="核對結果、要提醒的事…（@ 標記夥伴、# 加標籤）"
        onChange={change}
        onBlur={save}
      />
      <small className="muted" aria-live="polite">
        {state === 'saving'
          ? '儲存中…'
          : state === 'saved'
            ? '已儲存'
            : state === 'dirty'
              ? '點其他地方就會儲存'
              : '寫完會自動儲存。只有夥伴看得到，被標記的人會收到通知。'}
      </small>
    </div>
  )
}
