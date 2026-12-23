import type { ReactNode } from 'react'

/** 顯示 AI 的回答：只認得粗體、條列和網址，其他一律當純文字，不會插入 HTML */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|https?:\/\/[^\s<>()（）「」，。、！？；：]+)/g).map((part, i) => {
    if (/^\*\*[^*]+\*\*$/.test(part)) return <strong key={i}>{part.slice(2, -2)}</strong>
    if (/^https?:\/\//.test(part))
      return (
        <a key={i} href={part} target="_blank" rel="noopener noreferrer">
          {part}
        </a>
      )
    return part
  })
}

export default function AnswerText({ text }: { text: string }) {
  const blocks: ReactNode[] = []
  let items: string[] = []
  const flush = () => {
    if (!items.length) return
    blocks.push(
      <ul key={blocks.length}>
        {items.map((x, i) => (
          <li key={i}>{inline(x)}</li>
        ))}
      </ul>,
    )
    items = []
  }
  for (const line of text.split('\n')) {
    const item = /^\s*[-*•]\s+(.*)$/.exec(line)
    if (item) {
      items.push(item[1])
      continue
    }
    flush()
    if (line.trim()) blocks.push(<p key={blocks.length}>{inline(line.replace(/^#+\s+/, ''))}</p>)
  }
  flush()
  return <div className="ai-text">{blocks}</div>
}
