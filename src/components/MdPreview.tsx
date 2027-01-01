import { useDeferredValue, useMemo } from 'react'
import { hasMarkdown } from '../lib/markdown'
import type { Profile } from '../lib/supabase'
import MentionText from './MentionText'

/** 放在多行輸入框下面：用到 Markdown 格式時顯示存檔後看到的樣子，沒用到就不佔位置 */
export default function MdPreview({ text, members, inline }: { text: string; members?: Profile[]; inline?: boolean }) {
  const shown = useDeferredValue(text)
  const on = useMemo(() => hasMarkdown(shown, inline), [shown, inline])
  if (!on) return null
  return (
    <div className="md-preview" aria-label="預覽">
      <small className="muted">預覽</small>
      <MentionText text={shown} members={members} inline={inline} onTagClick={null} />
    </div>
  )
}
