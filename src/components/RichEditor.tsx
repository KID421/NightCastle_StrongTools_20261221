import { useRef, useState, type ReactNode } from 'react'
import { useEditor, EditorContent, type Editor } from '@tiptap/react'
import { NodeSelection, TextSelection } from '@tiptap/pm/state'
import StarterKit from '@tiptap/starter-kit'
import Youtube from '@tiptap/extension-youtube'
import TextAlign from '@tiptap/extension-text-align'
import Highlight from '@tiptap/extension-highlight'
import { Placeholder } from '@tiptap/extensions'
import { Markdown } from '@tiptap/markdown'
import {
  AlignCenter,
  AlignLeft,
  Bold,
  Code2,
  Heading2,
  Heading3,
  Highlighter,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Loader2,
  Minus,
  Pilcrow,
  Quote,
  Redo2,
  Strikethrough,
  Underline as UnderlineIcon,
  Undo2,
  Unlink,
  Clapperboard as YoutubeIcon,
  FileCode2,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { uploadReceipt } from '../lib/receipts'
import { usePopover } from '../lib/popover'
import EmojiPicker from './EmojiPicker'
import type { Profile } from '../lib/supabase'
import type { SuggestionItem } from './editor/SuggestionList'
import {
  StoredImage,
  hashtag,
  hydrateEditorImages,
  isValidTag,
  looksLikeMarkdown,
  memberMention,
} from './editor/extensions'

/** 插入圖片或影片後，把游標移到它後面，避免接著打字或插 emoji 時把它取代掉 */
const caretAfterNode = ({ tr }: { tr: import('@tiptap/pm/state').Transaction }) => {
  if (tr.selection instanceof NodeSelection) {
    const pos = tr.selection.to
    if (pos >= tr.doc.content.size) tr.insert(pos, tr.doc.type.schema.nodes.paragraph.create())
    tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(pos + 1, tr.doc.content.size))))
  }
  return true
}

const normalizeUrl = (u: string) => {
  const s = u.trim()
  if (!s) return ''
  if (/^(https?:|mailto:)/i.test(s)) return s
  return `https://${s}`
}

export default function RichEditor({
  initialHtml,
  onChange,
  bucket,
  folder,
  onUploaded,
  onError,
  placeholder = '開始寫…',
  members = [],
  tags = [],
}: {
  initialHtml: string
  onChange: (html: string) => void
  bucket: string
  folder: string
  onUploaded: (path: string) => void
  onError: (msg: string) => void
  placeholder?: string
  /** @ 可以標記的夥伴 */
  members?: Profile[]
  /** # 輸入時建議的既有標籤 */
  tags?: string[]
}) {
  const [uploading, setUploading] = useState(0)
  const [mdMode, setMdMode] = useState(false)
  const [mdText, setMdText] = useState('')
  // 選單資料放在 ref，夥伴或標籤更新時不用重建編輯器
  const membersRef = useRef(members)
  membersRef.current = members
  const tagsRef = useRef(tags)
  tagsRef.current = tags

  const memberItems = (q: string): SuggestionItem[] => {
    const k = q.trim().toLowerCase()
    return membersRef.current
      .filter((m) => (m.display_name ?? '').toLowerCase().includes(k))
      .slice(0, 8)
      .map((m) => ({ id: m.id, label: m.display_name ?? '夥伴', avatar: m.avatar_url }))
  }

  const tagItems = (q: string): SuggestionItem[] => {
    const k = q.trim().replace(/^#+/, '')
    // 「#」後面還沒打字（或接著打 #、空白要做標題）就不跳選單
    if (!k || !isValidTag(k)) return []
    const found = tagsRef.current.filter((t) => t.toLowerCase().includes(k.toLowerCase())).slice(0, 6)
    const items: SuggestionItem[] = found.map((t) => ({ id: t, label: t }))
    if (!found.some((t) => t === k)) items.unshift({ id: k, label: k, title: k, hint: '新標籤' })
    return items
  }

  const fileInput = useRef<HTMLInputElement>(null)
  const editorRef = useRef<Editor | null>(null)

  const uploadImages = async (files: File[], at?: number) => {
    const imgs = files.filter((f) => f.type.startsWith('image/'))
    if (!imgs.length) return false
    setUploading((n) => n + imgs.length)
    for (const f of imgs) {
      try {
        const path = await uploadReceipt(folder, f, bucket)
        onUploaded(path)
        const { data } = await supabase.storage.from(bucket).createSignedUrl(path, 3600)
        const ed = editorRef.current
        if (!ed) continue
        const node = { type: 'image', attrs: { src: data?.signedUrl ?? '', path, alt: '' } }
        if (at !== undefined) ed.chain().insertContentAt(at, node).command(caretAfterNode).run()
        else ed.chain().focus().insertContent(node).command(caretAfterNode).run()
      } catch (e) {
        onError(`圖片上傳失敗：${(e as Error).message}`)
      } finally {
        setUploading((n) => n - 1)
      }
    }
    return true
  }

  const editor = useEditor({
    shouldRerenderOnTransaction: true,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: { openOnClick: false, autolink: true, defaultProtocol: 'https' },
      }),
      StoredImage.configure({ allowBase64: false }),
      Youtube.configure({ nocookie: true, modestBranding: true, width: 640, height: 360 }),
      TextAlign.configure({ types: ['heading', 'paragraph'], alignments: ['left', 'center'] }),
      Highlight,
      Placeholder.configure({ placeholder }),
      memberMention(memberItems),
      hashtag(tagItems),
      Markdown.configure({ markedOptions: { gfm: true, breaks: true } }),
    ],
    content: initialHtml,
    onUpdate: ({ editor }) => onChange(editor.isEmpty ? '' : editor.getHTML()),
    editorProps: {
      attributes: { class: 'rich-content rich-editable' },
      handlePaste: (_view, event) => {
        const files = [...(event.clipboardData?.files ?? [])]
        if (files.some((f) => f.type.startsWith('image/'))) {
          event.preventDefault()
          void uploadImages(files)
          return true
        }
        // 從記事本、GitHub、HackMD 貼上的 Markdown 直接轉成格式
        const text = event.clipboardData?.getData('text/plain') ?? ''
        const html = event.clipboardData?.getData('text/html') ?? ''
        const ed = editorRef.current
        if (!html && ed && looksLikeMarkdown(text)) {
          event.preventDefault()
          ed.chain().focus().insertContent(text, { contentType: 'markdown' }).run()
          void hydrateEditorImages(ed, bucket)
          return true
        }
        return false
      },
      handleDrop: (view, event) => {
        const files = [...(event.dataTransfer?.files ?? [])]
        if (!files.some((f) => f.type.startsWith('image/'))) return false
        event.preventDefault()
        const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos
        void uploadImages(files, pos)
        return true
      },
    },
  })
  editorRef.current = editor

  if (!editor) return null

  const c = () => editor.chain().focus()

  return (
    <div className="rich-editor">
      <div className="rt-toolbar" role="toolbar" aria-label="文字格式">
        <Btn label="內文" on={editor.isActive('paragraph')} onClick={() => c().setParagraph().run()}>
          <Pilcrow size={16} />
        </Btn>
        <Btn
          label="大標題"
          on={editor.isActive('heading', { level: 2 })}
          onClick={() => c().toggleHeading({ level: 2 }).run()}
        >
          <Heading2 size={16} />
        </Btn>
        <Btn
          label="小標題"
          on={editor.isActive('heading', { level: 3 })}
          onClick={() => c().toggleHeading({ level: 3 }).run()}
        >
          <Heading3 size={16} />
        </Btn>
        <span className="rt-sep" />
        <Btn label="粗體 (Ctrl+B)" on={editor.isActive('bold')} onClick={() => c().toggleBold().run()}>
          <Bold size={16} />
        </Btn>
        <Btn label="斜體 (Ctrl+I)" on={editor.isActive('italic')} onClick={() => c().toggleItalic().run()}>
          <Italic size={16} />
        </Btn>
        <Btn label="底線 (Ctrl+U)" on={editor.isActive('underline')} onClick={() => c().toggleUnderline().run()}>
          <UnderlineIcon size={16} />
        </Btn>
        <Btn label="刪除線" on={editor.isActive('strike')} onClick={() => c().toggleStrike().run()}>
          <Strikethrough size={16} />
        </Btn>
        <Btn label="螢光筆" on={editor.isActive('highlight')} onClick={() => c().toggleHighlight().run()}>
          <Highlighter size={16} />
        </Btn>
        <LinkButton editor={editor} />
        <span className="rt-sep" />
        <Btn label="項目清單" on={editor.isActive('bulletList')} onClick={() => c().toggleBulletList().run()}>
          <List size={16} />
        </Btn>
        <Btn label="編號清單" on={editor.isActive('orderedList')} onClick={() => c().toggleOrderedList().run()}>
          <ListOrdered size={16} />
        </Btn>
        <Btn label="引用" on={editor.isActive('blockquote')} onClick={() => c().toggleBlockquote().run()}>
          <Quote size={16} />
        </Btn>
        <Btn label="程式碼區塊" on={editor.isActive('codeBlock')} onClick={() => c().toggleCodeBlock().run()}>
          <Code2 size={16} />
        </Btn>
        <Btn label="分隔線" onClick={() => c().setHorizontalRule().run()}>
          <Minus size={16} />
        </Btn>
        <Btn
          label="置中"
          on={editor.isActive({ textAlign: 'center' })}
          onClick={() =>
            editor.isActive({ textAlign: 'center' }) ? c().setTextAlign('left').run() : c().setTextAlign('center').run()
          }
        >
          {editor.isActive({ textAlign: 'center' }) ? <AlignLeft size={16} /> : <AlignCenter size={16} />}
        </Btn>
        <span className="rt-sep" />
        <Btn label="插入圖片" onClick={() => fileInput.current?.click()}>
          {uploading ? <Loader2 size={16} className="spin" /> : <ImagePlus size={16} />}
        </Btn>
        <VideoButton editor={editor} />
        <EmojiPicker label="插入表情符號" onPick={(e) => editor.chain().focus().insertContent(e).run()} />
        <span className="rt-grow" />
        <Btn
          label={mdMode ? '回到一般編輯' : '用 Markdown 編輯'}
          on={mdMode}
          onClick={() => {
            if (!mdMode) {
              setMdText(editor.getMarkdown())
              setMdMode(true)
            } else {
              setMdMode(false)
              void hydrateEditorImages(editor, bucket)
            }
          }}
        >
          <FileCode2 size={16} />
        </Btn>
        <Btn label="復原 (Ctrl+Z)" disabled={!editor.can().undo()} onClick={() => c().undo().run()}>
          <Undo2 size={16} />
        </Btn>
        <Btn label="重做" disabled={!editor.can().redo()} onClick={() => c().redo().run()}>
          <Redo2 size={16} />
        </Btn>
      </div>
      <div hidden={mdMode}>
        <EditorContent editor={editor} />
      </div>
      {mdMode && (
        <textarea
          className="rt-markdown"
          spellCheck={false}
          value={mdText}
          placeholder={
            '# 大標題\n\n**粗體**、*斜體*、[連結](https://…)\n\n- 清單\n\n@[名字](member:…) 會變成標記，#標籤 後面不要空白'
          }
          onChange={(e) => {
            setMdText(e.target.value)
            editor.commands.setContent(e.target.value, { contentType: 'markdown', emitUpdate: true })
          }}
        />
      )}
      {uploading > 0 && (
        <div className="rt-status muted small-text">
          <Loader2 size={13} className="spin" /> 正在上傳 {uploading} 張圖片…
        </div>
      )}
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          void uploadImages([...(e.target.files ?? [])])
          e.target.value = ''
        }}
      />
    </div>
  )
}

function Btn({
  on,
  label,
  onClick,
  children,
  disabled,
}: {
  on?: boolean
  label: string
  onClick: () => void
  children: ReactNode
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      className={`rt-btn ${on ? 'on' : ''}`}
      title={label}
      aria-label={label}
      aria-pressed={on}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  )
}

function LinkButton({ editor }: { editor: Editor }) {
  const pop = usePopover(320, 140)
  const [url, setUrl] = useState('')
  const active = editor.isActive('link')

  const open = () => {
    setUrl((editor.getAttributes('link').href as string) ?? '')
    pop.setOpen((o) => !o)
  }

  const apply = (e: { preventDefault: () => void }) => {
    e.preventDefault()
    const href = normalizeUrl(url)
    const chain = editor.chain().focus().extendMarkRange('link')
    if (!href) chain.unsetLink().run()
    else if (editor.state.selection.empty && !active)
      chain.insertContent({ type: 'text', text: url.trim(), marks: [{ type: 'link', attrs: { href } }] }).run()
    else chain.setLink({ href }).run()
    pop.setOpen(false)
  }

  return (
    <>
      <button
        ref={pop.anchor}
        type="button"
        className={`rt-btn ${active ? 'on' : ''}`}
        title="連結"
        aria-label="連結"
        onMouseDown={(e) => e.preventDefault()}
        onClick={open}
      >
        <Link2 size={16} />
      </button>
      {pop.open && (
        <div ref={pop.panel} className="popover rt-pop" style={pop.style}>
          <div className="rt-pop-form" onKeyDown={(e) => e.key === 'Enter' && apply(e)}>
            <input
              autoFocus
              placeholder="貼上網址，例：discord.gg/xxxx"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
            <div className="row-left">
              <button type="button" className="small" onClick={apply}>
                {active ? '更新' : '加入連結'}
              </button>
              {active && (
                <button
                  type="button"
                  className="ghost small"
                  onClick={() => {
                    editor.chain().focus().extendMarkRange('link').unsetLink().run()
                    pop.setOpen(false)
                  }}
                >
                  <Unlink size={13} /> 移除連結
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}

function VideoButton({ editor }: { editor: Editor }) {
  const pop = usePopover(340, 160)
  const [url, setUrl] = useState('')
  const [err, setErr] = useState<string | null>(null)

  const apply = (e: { preventDefault: () => void }) => {
    e.preventDefault()
    const ok = editor.chain().focus().setYoutubeVideo({ src: url.trim() }).command(caretAfterNode).run()
    if (!ok) return setErr('看起來不是 YouTube 影片網址')
    setUrl('')
    setErr(null)
    pop.setOpen(false)
  }

  return (
    <>
      <button
        ref={pop.anchor}
        type="button"
        className="rt-btn"
        title="插入 YouTube 影片"
        aria-label="插入 YouTube 影片"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => pop.setOpen((o) => !o)}
      >
        <YoutubeIcon size={16} />
      </button>
      {pop.open && (
        <div ref={pop.panel} className="popover rt-pop" style={pop.style}>
          <div className="rt-pop-form" onKeyDown={(e) => e.key === 'Enter' && apply(e)}>
            <input
              autoFocus
              placeholder="YouTube 影片網址"
              value={url}
              onChange={(e) => {
                setUrl(e.target.value)
                setErr(null)
              }}
            />
            {err && <small className="error">{err}</small>}
            <div className="row-left">
              <button type="button" className="small" onClick={apply}>
                插入影片
              </button>
              <small className="muted">也可以直接把 YouTube 網址貼進內文</small>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
