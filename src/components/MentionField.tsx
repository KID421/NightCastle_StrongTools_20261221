import { useEffect, useRef } from 'react'
import { useEditor, EditorContent } from '@tiptap/react'
import { Extension, type JSONContent } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { Slice } from '@tiptap/pm/model'
import { Placeholder } from '@tiptap/extensions'
import type { Profile } from '../lib/supabase'
import { loadAllTags, tokenize } from '../lib/mentions'
import { hashtag, isValidTag, memberMention } from './editor/extensions'
import type { SuggestionItem } from './editor/SuggestionList'
import EmojiPicker from './EmojiPicker'
import MdPreview from './MdPreview'

export interface MentionFieldProps {
  value: string
  onChange?: (text: string) => void
  /** 離開輸入框時（適合自動儲存） */
  onBlur?: (text: string) => void
  members: Profile[]
  placeholder?: string
  /** 最小高度（行） */
  rows?: number
  autoFocus?: boolean
  /** 只能輸入一行（題目、選項） */
  singleLine?: boolean
  /** 單行時按 Enter */
  onEnter?: () => void
  className?: string
}

/** 純文字 → 編輯器內容：每一行一個段落，標記與標籤變成小膠囊 */
function toDoc(text: string): JSONContent {
  const lines = text.split('\n')
  return {
    type: 'doc',
    content: lines.map((line) => {
      const content: JSONContent[] = []
      for (const t of tokenize(line)) {
        if (t.type === 'text' && t.text) content.push({ type: 'text', text: t.text })
        else if (t.type === 'link') content.push({ type: 'text', text: t.url })
        else if (t.type === 'mention')
          content.push({ type: 'mention', attrs: { id: t.id, label: t.label, mentionSuggestionChar: '@' } })
        else if (t.type === 'tag')
          content.push({ type: 'hashtag', attrs: { id: t.tag, label: t.tag, mentionSuggestionChar: '#' } })
      }
      return content.length ? { type: 'paragraph', content } : { type: 'paragraph' }
    }),
  }
}

/** 編輯器內容 → 純文字 */
function toText(doc: JSONContent): string {
  const inline = (nodes: JSONContent[] = []): string =>
    nodes
      .map((n) => {
        if (n.type === 'text') return n.text ?? ''
        if (n.type === 'hardBreak') return '\n'
        if (n.type === 'mention') return `@[${n.attrs?.label ?? ''}](member:${n.attrs?.id ?? ''})`
        if (n.type === 'hashtag') return `#${n.attrs?.label ?? n.attrs?.id ?? ''}`
        return inline(n.content)
      })
      .join('')
  return (doc.content ?? [])
    .map((p) => inline(p.content))
    .join('\n')
    .replace(/\s+$/, '')
}

/** 單行輸入：Enter 不換行（@／# 選單開著時，Enter 仍由選單處理） */
const enterKey = (onEnter: () => void) =>
  Extension.create({
    name: 'singleLineEnter',
    addKeyboardShortcuts() {
      const run = () => {
        if (document.querySelector('.suggest-pop:not([style*="display: none"])')) return false
        onEnter()
        return true
      }
      return { Enter: run, 'Shift-Enter': run }
    },
    priority: 1000,
  })

/** 可以 @ 標記夥伴、# 加標籤的說明欄位（用在待辦、行程、活動專案） */
export default function MentionField({
  value,
  onChange,
  onBlur,
  members,
  placeholder = '輸入說明，@ 標記夥伴、# 加標籤',
  rows = 4,
  autoFocus,
  singleLine,
  onEnter,
  className,
}: MentionFieldProps) {
  const membersRef = useRef(members)
  membersRef.current = members
  const tagsRef = useRef<string[]>([])
  const lastText = useRef(value)
  const cb = useRef({ onChange, onBlur, onEnter })
  cb.current = { onChange, onBlur, onEnter }

  useEffect(() => {
    void loadAllTags().then((t) => (tagsRef.current = t))
  }, [])

  const memberItems = (q: string): SuggestionItem[] => {
    const k = q.trim().toLowerCase()
    return membersRef.current
      .filter((m) => (m.display_name ?? '').toLowerCase().includes(k))
      .slice(0, 8)
      .map((m) => ({ id: m.id, label: m.display_name ?? '夥伴', avatar: m.avatar_url }))
  }
  const tagItems = (q: string): SuggestionItem[] => {
    const k = q.trim().replace(/^#+/, '')
    if (!k || !isValidTag(k)) return []
    const found = tagsRef.current.filter((t) => t.toLowerCase().includes(k.toLowerCase())).slice(0, 6)
    const items: SuggestionItem[] = found.map((t) => ({ id: t, label: t }))
    if (!found.some((t) => t === k)) items.unshift({ id: k, label: k, title: k, hint: '新標籤' })
    return items
  }

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: false,
        bold: false,
        italic: false,
        strike: false,
        underline: false,
        code: false,
        codeBlock: false,
        blockquote: false,
        bulletList: false,
        orderedList: false,
        listItem: false,
        listKeymap: false,
        horizontalRule: false,
        link: false,
        trailingNode: false,
        dropcursor: false,
        ...(singleLine ? { hardBreak: false as const } : {}),
      }),
      ...(singleLine ? [enterKey(() => cb.current.onEnter?.())] : []),
      Placeholder.configure({ placeholder }),
      memberMention(memberItems),
      hashtag(tagItems),
    ],
    content: toDoc(value),
    autofocus: autoFocus ? 'end' : false,
    editorProps: {
      attributes: { class: 'mention-field-input', style: `min-height:${rows * 1.55}em` },
      // 貼上時只取純文字（避免帶進其他網站的格式）
      handlePaste: (view, event) => {
        const text = event.clipboardData?.getData('text/plain')
        if (!text) return false
        const clean = singleLine ? text.trim().replace(/\s*[\r\n]+\s*/g, ' ') : text.replace(/\r\n?/g, '\n')
        const node = view.state.schema.nodeFromJSON(toDoc(clean))
        view.dispatch(view.state.tr.replaceSelection(new Slice(node.content, 1, 1)).scrollIntoView())
        return true
      },
    },
    onUpdate: ({ editor }) => {
      const text = toText(editor.getJSON())
      lastText.current = text
      cb.current.onChange?.(text)
    },
    onBlur: ({ editor }) => cb.current.onBlur?.(toText(editor.getJSON())),
  })

  // 外部改了值（例如即時同步別人修改）且不在編輯中時，更新內容
  useEffect(() => {
    if (!editor || editor.isFocused || value === lastText.current) return
    lastText.current = value
    editor.commands.setContent(toDoc(value), { emitUpdate: false })
  }, [value, editor])

  return (
    <div className={`mention-field ${className ?? ''}`}>
      <EditorContent editor={editor} />
      <div className="mention-field-tools">
        <EmojiPicker onPick={(e) => editor?.chain().focus().insertContent(e).run()} />
      </div>
      <MdPreview text={value} members={members} inline={singleLine} />
    </div>
  )
}
