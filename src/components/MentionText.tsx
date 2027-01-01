import { Fragment, useMemo, type ReactNode } from 'react'
import type { Profile } from '../lib/supabase'
import { openSearch } from '../lib/mentions'
import { parseBlocks, parseInline, type Block, type Inline } from '../lib/markdown'

interface Options {
  members?: Profile[]
  onTagClick?: ((tag: string) => void) | null
  noLinks?: boolean
}

function renderInline(nodes: Inline[], o: Options): ReactNode {
  return nodes.map((t, i) => {
    switch (t.type) {
      case 'text':
        return <Fragment key={i}>{t.text}</Fragment>
      case 'br':
        return <br key={i} />
      case 'code':
        return <code key={i}>{t.text}</code>
      case 'strong':
        return <strong key={i}>{renderInline(t.children, o)}</strong>
      case 'em':
        return <em key={i}>{renderInline(t.children, o)}</em>
      case 'del':
        return <del key={i}>{renderInline(t.children, o)}</del>
      case 'url':
      case 'link':
        if (o.noLinks)
          return <Fragment key={i}>{t.type === 'url' ? t.url.replace(/^https?:\/\//, '') : renderInline(t.children, o)}</Fragment>
        return (
          <a key={i} href={t.url} title={t.url} target="_blank" rel="noreferrer noopener">
            {t.type === 'url' ? t.url.replace(/^https?:\/\//, '') : renderInline(t.children, o)}
          </a>
        )
      case 'event':
        return <Fragment key={i}>#{t.name}</Fragment>
      case 'mention': {
        const name = o.members?.find((m) => m.id === t.id)?.display_name ?? t.label
        return (
          <span key={i} className="mention" title={name}>
            @{name}
          </span>
        )
      }
      case 'tag': {
        const click = o.onTagClick
        if (!click)
          return (
            <span key={i} className="hashtag">
              #{t.tag}
            </span>
          )
        return (
          <button key={i} type="button" className="hashtag" onClick={() => click(t.tag)}>
            #{t.tag}
          </button>
        )
      }
    }
  })
}

function renderBlocks(blocks: Block[], o: Options): ReactNode {
  return blocks.map((b, i) => {
    switch (b.type) {
      case 'p':
        return <p key={i}>{renderInline(b.text, o)}</p>
      case 'heading':
        // 頁面本身已經有 h1、h2，內文的標題從下一層開始
        return (
          <div key={i} className={`md-h md-h${Math.min(b.level, 4)}`} role="heading" aria-level={Math.min(b.level + 2, 6)}>
            {renderInline(b.text, o)}
          </div>
        )
      case 'hr':
        return <hr key={i} />
      case 'code':
        return (
          <pre key={i}>
            <code>{b.text}</code>
          </pre>
        )
      case 'quote':
        return <blockquote key={i}>{renderBlocks(b.children, o)}</blockquote>
      case 'list': {
        const items = b.items.map((x, n) => (
          <li key={n} className={x.done === undefined ? undefined : 'md-task'}>
            {x.done !== undefined && <input type="checkbox" checked={x.done} disabled readOnly aria-label={x.done ? '已完成' : '未完成'} />}
            {renderInline(x.text, o)}
            {renderBlocks(x.children, o)}
          </li>
        ))
        return b.ordered ? (
          <ol key={i} start={b.start}>
            {items}
          </ol>
        ) : (
          <ul key={i}>{items}</ul>
        )
      }
      case 'table':
        return (
          <div key={i} className="md-table">
            <table>
              <thead>
                <tr>
                  {b.head.map((c, n) => (
                    <th key={n} style={{ textAlign: b.align[n] }}>
                      {renderInline(c, o)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {b.rows.map((r, k) => (
                  <tr key={k}>
                    {r.map((c, n) => (
                      <td key={n} style={{ textAlign: b.align[n] }}>
                        {renderInline(c, o)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
    }
  })
}

/** 顯示使用者輸入的文字：Markdown、@標記、#標籤、網址。不會插入 HTML */
export default function MentionText({
  text,
  members,
  className,
  inline,
  onTagClick = (t) => openSearch(`#${t}`),
  noLinks,
}: {
  text: string | null | undefined
  members?: Profile[]
  className?: string
  /** 放在標題、選項、一行備註等行內位置：只有粗體、連結等，沒有標題和清單 */
  inline?: boolean
  /** 給 null 時標籤不能點（公開頁、按鈕裡面） */
  onTagClick?: ((tag: string) => void) | null
  /** 整塊已經是連結時，裡面的連結只顯示文字 */
  noLinks?: boolean
}) {
  const nodes = useMemo(
    () => (inline ? { inline: parseInline(text ?? '') } : { blocks: parseBlocks(text ?? '') }),
    [text, inline],
  )
  if (!text) return null
  const o = { members, onTagClick, noLinks }
  if (nodes.blocks) return <div className={`mention-text md ${className ?? ''}`}>{renderBlocks(nodes.blocks, o)}</div>
  return <span className={`mention-text ${className ?? ''}`}>{renderInline(nodes.inline, o)}</span>
}
