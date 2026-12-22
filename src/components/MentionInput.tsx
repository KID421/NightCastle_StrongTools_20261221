import { useState } from 'react'
import MentionTextarea from './MentionTextarea'
import MentionText from './MentionText'
import type { MentionFieldProps } from './MentionField'

/** 單行的 @／# 輸入框。點進去才載入編輯器，題目很多時也不會變慢 */
export default function MentionInput(props: Omit<MentionFieldProps, 'rows' | 'singleLine'>) {
  const [on, setOn] = useState(!!props.autoFocus)
  if (on) return <MentionTextarea {...props} rows={1} singleLine autoFocus />
  return (
    <div className={`mention-field ${props.className ?? ''}`}>
      <div
        className="mention-field-input"
        role="textbox"
        tabIndex={0}
        aria-label={props.placeholder}
        onFocus={() => setOn(true)}
      >
        {props.value ? (
          <MentionText inline text={props.value} members={props.members} onTagClick={null} />
        ) : (
          <span className="muted">{props.placeholder}</span>
        )}
      </div>
    </div>
  )
}
