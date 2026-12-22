import { useRef, type InputHTMLAttributes } from 'react'
import EmojiPicker from './EmojiPicker'

/** 單行輸入框＋表情符號按鈕 */
export default function EmojiInput({
  value,
  onValue,
  wrapClass = '',
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  value: string
  onValue: (v: string) => void
  wrapClass?: string
}) {
  const ref = useRef<HTMLInputElement>(null)
  return (
    <div className={`emoji-input ${wrapClass}`}>
      <input ref={ref} value={value} onChange={(e) => onValue(e.target.value)} {...props} />
      <EmojiPicker target={ref} value={value} onInsert={onValue} />
    </div>
  )
}
