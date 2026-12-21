import { InputRule, type Editor, type MarkdownToken, type MarkdownParseHelpers } from '@tiptap/core'
import { ReactRenderer } from '@tiptap/react'
import Image from '@tiptap/extension-image'
import Mention from '@tiptap/extension-mention'
import type { SuggestionOptions, SuggestionProps } from '@tiptap/suggestion'
import { supabase } from '../../lib/supabase'
import SuggestionList, { type SuggestionItem, type SuggestionListRef } from './SuggestionList'

/** 標籤可以用的字：中英數、底線、連字號（不含空白與標點，避免吃到句子） */
export const TAG_CHARS = '[^\\s#@.,!?;:()\\[\\]{}<>"\'`，。！？、；：（）「」『』《》【】]'
const TAG_BODY = new RegExp(`^${TAG_CHARS}{1,40}$`)
export const isValidTag = (t: string) => TAG_BODY.test(t)

/* ---------- 下拉選單 ---------- */

function suggestionRender(char: string) {
  return () => {
    let comp: ReactRenderer<SuggestionListRef> | null = null
    let box: HTMLDivElement | null = null

    const place = (props: SuggestionProps<SuggestionItem>) => {
      if (!box) return
      box.style.display = props.items.length ? '' : 'none'
      const r = props.clientRect?.()
      if (!r) return
      const w = 260
      const left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8))
      const below = window.innerHeight - r.bottom
      box.style.left = `${left}px`
      box.style.width = `${w}px`
      if (below < 240 && r.top > below) {
        box.style.top = ''
        box.style.bottom = `${window.innerHeight - r.top + 6}px`
      } else {
        box.style.bottom = ''
        box.style.top = `${r.bottom + 6}px`
      }
    }

    return {
      onStart: (props: SuggestionProps<SuggestionItem>) => {
        comp = new ReactRenderer(SuggestionList, { props: { ...props, char }, editor: props.editor })
        box = document.createElement('div')
        box.className = 'popover suggest-pop'
        box.style.position = 'fixed'
        box.style.zIndex = '90'
        box.appendChild(comp.element)
        document.body.appendChild(box)
        place(props)
      },
      onUpdate: (props: SuggestionProps<SuggestionItem>) => {
        comp?.updateProps({ ...props, char })
        place(props)
      },
      onKeyDown: (props: { event: KeyboardEvent; view: unknown; range: unknown }) => {
        if (props.event.key === 'Escape') {
          if (box) box.style.display = 'none'
          return true
        }
        if (!box || box.style.display === 'none') return false
        return comp?.ref?.onKeyDown(props as never) ?? false
      },
      onExit: () => {
        box?.remove()
        comp?.destroy()
        box = null
        comp = null
      },
    }
  }
}

/* ---------- @ 標記夥伴 ---------- */

export function memberMention(getItems: (q: string) => SuggestionItem[]) {
  return Mention.extend({
    // Markdown：@[名字](member:id)
    renderMarkdown: (node: { attrs?: Record<string, string> }) =>
      `@[${node.attrs?.label ?? ''}](member:${node.attrs?.id ?? ''})`,
    parseMarkdown: (token: MarkdownToken, h: MarkdownParseHelpers) =>
      h.createNode('mention', (token.attributes as Record<string, string>) ?? {}),
    markdownTokenizer: {
      name: 'mention',
      level: 'inline',
      start: (src: string) => src.indexOf('@['),
      tokenize: (src: string) => {
        const m = /^@\[([^\]\n]{1,64})\]\(member:([0-9a-f-]{36})\)/.exec(src)
        if (!m) return undefined
        return { type: 'mention', raw: m[0], attributes: { id: m[2], label: m[1] } }
      },
    },
  }).configure({
    HTMLAttributes: { class: 'mention' },
    renderText: ({ node }) => `@${node.attrs.label ?? node.attrs.id}`,
    renderHTML: ({ options, node }) => ['span', options.HTMLAttributes, `@${node.attrs.label ?? node.attrs.id}`],
    suggestion: {
      char: '@',
      items: ({ query }) => getItems(query),
      render: suggestionRender('@'),
    } as Partial<SuggestionOptions>,
  })
}

/* ---------- # 標籤 ---------- */

export function hashtag(getItems: (q: string) => SuggestionItem[]) {
  return Mention.extend({
    name: 'hashtag',
    // Markdown：#標籤。標題要「#」後面接空白，標籤後面緊接文字，兩者不會混在一起
    renderMarkdown: (node: { attrs?: Record<string, string> }) => `#${node.attrs?.label ?? node.attrs?.id ?? ''}`,
    parseMarkdown: (token: MarkdownToken, h: MarkdownParseHelpers) =>
      h.createNode('hashtag', { ...((token.attributes as Record<string, string>) ?? {}), mentionSuggestionChar: '#' }),
    markdownTokenizer: {
      name: 'hashtag',
      level: 'inline',
      start: (src: string) => {
        const m = new RegExp(`(^|[\\s(（])#${TAG_CHARS}`).exec(src)
        return m ? m.index + m[1].length : -1
      },
      tokenize: (src: string) => {
        const m = new RegExp(`^#(${TAG_CHARS}{1,40})`).exec(src)
        if (!m) return undefined
        return { type: 'hashtag', raw: m[0], attributes: { id: m[1], label: m[1] } }
      },
    },
    // 打完「#標籤」再按空白或標點，自動變成標籤（不用一定從選單挑）
    addInputRules() {
      const type = this.type
      return [
        new InputRule({
          find: new RegExp(`(?:^|\\s)#(${TAG_CHARS}{1,40})([\\s,.!?，。！？、])$`),
          handler: ({ state, range, match }) => {
            const lead = match[0].length - match[0].trimStart().length
            const from = range.from + lead
            const tag = match[1]
            const tr = state.tr
            tr.replaceWith(from, range.to, [
              type.create({ id: tag, label: tag, mentionSuggestionChar: '#' }),
              state.schema.text(match[2]),
            ])
          },
        }),
      ]
    },
  }).configure({
    HTMLAttributes: { class: 'hashtag' },
    renderText: ({ node }) => `#${node.attrs.label ?? node.attrs.id}`,
    renderHTML: ({ options, node }) => ['span', options.HTMLAttributes, `#${node.attrs.label ?? node.attrs.id}`],
    suggestion: {
      char: '#',
      items: ({ query }) => getItems(query),
      render: suggestionRender('#'),
    } as Partial<SuggestionOptions>,
  })
}

/* ---------- 圖片：記住 storage 路徑 ---------- */

/** 自己上傳的圖片：除了 src 再記一個 data-path，存檔時只留路徑（限時網址會過期） */
export const StoredImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      path: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-path'),
        renderHTML: (attrs) => (attrs.path ? { 'data-path': attrs.path } : {}),
      },
    }
  },
  // Markdown：自己上傳的圖片寫成 ![](nc:路徑)
  renderMarkdown: (node: { attrs?: Record<string, string> }) => {
    const a = node.attrs ?? {}
    return `![${a.alt ?? ''}](${a.path ? `nc:${a.path}` : (a.src ?? '')})`
  },
  parseMarkdown: (token: MarkdownToken, h: MarkdownParseHelpers) => {
    const href = (token.href as string) ?? ''
    const own = href.startsWith('nc:')
    return h.createNode('image', {
      src: own ? '' : href,
      path: own ? href.slice(3) : null,
      alt: (token.text as string) ?? '',
      title: (token.title as string) ?? null,
    })
  },
})

/** 編輯器裡還沒有網址的自有圖片，補上限時網址 */
export async function hydrateEditorImages(editor: Editor, bucket: string) {
  const need: { pos: number; path: string }[] = []
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === 'image' && node.attrs.path && !node.attrs.src) need.push({ pos, path: node.attrs.path })
  })
  if (!need.length) return
  const { data } = await supabase.storage.from(bucket).createSignedUrls([...new Set(need.map((n) => n.path))], 3600)
  const map = new Map((data ?? []).map((d) => [d.path, d.signedUrl]))
  if (editor.isDestroyed) return
  const tr = editor.state.tr
  for (const n of need) {
    const node = tr.doc.nodeAt(n.pos)
    const url = map.get(n.path)
    if (node && url) tr.setNodeMarkup(n.pos, undefined, { ...node.attrs, src: url })
  }
  tr.setMeta('addToHistory', false)
  editor.view.dispatch(tr)
}

/** 看起來像 Markdown 的純文字（貼上時轉換） */
export const looksLikeMarkdown = (s: string) =>
  /^(#{1,6}\s|[-*+]\s|\d+\.\s|>\s|```|---\s*$)/m.test(s) || /\*\*[^*\n]+\*\*|\[[^\]\n]+\]\([^)\s]+\)/.test(s)
