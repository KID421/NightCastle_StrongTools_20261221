import { useState, type RefObject } from 'react'
import { Smile } from 'lucide-react'
import { usePopover } from '../lib/popover'

const groups: { key: string; label: string; icon: string; list: string }[] = [
  {
    key: 'smile',
    label: '表情',
    icon: '😀',
    list: '😀 😃 😄 😁 😆 😅 🤣 😂 🙂 😉 😊 😇 🥰 😍 🤩 😘 😋 😛 😜 🤪 😎 🤓 🥳 😏 😌 😴 🤤 😪 😮‍💨 🤔 🤫 🤭 🫡 🤗 🙄 😬 😐 😶 🫠 😳 🥺 😢 😭 😤 😠 😡 🤯 😱 😨 😰 🥵 🥶 🤒 🤕 🤢 🤮 🤧 😵 😵‍💫 🤑 🤠 😈 👻 💀 👽 🤖 💩 🙈 🙉 🙊',
  },
  {
    key: 'hand',
    label: '手勢與人',
    icon: '👍',
    list: '👍 👎 👌 🤌 ✌️ 🤞 🫰 🤟 🤘 🤙 👋 🙌 👏 🫶 🙏 🤝 💪 ✍️ 👀 🫵 👉 👈 👆 👇 ☝️ ✋ 🖐️ 🫡 🧑‍💻 🧑‍🎨 🧑‍🍳 🧑‍🔧 🧑‍🏫 🙋 🙆 🙅 🤷 🤦 💁 🧑‍🤝‍🧑 👯 🕺 💃 🏃 🚶',
  },
  {
    key: 'heart',
    label: '愛心與符號',
    icon: '❤️',
    list: '❤️ 🧡 💛 💚 🩵 💙 💜 🖤 🤍 🤎 💖 💗 💓 💕 💯 ✨ ⭐ 🌟 💫 🔥 💥 💢 💤 💬 💭 ✅ ☑️ ✔️ ❌ ❗ ❓ ⚠️ 🚫 ⛔ 🔴 🟠 🟡 🟢 🔵 🟣 ⚫ ⚪ 🔺 🔻 ➡️ ⬅️ ⬆️ ⬇️ 🔁 🆕 🆗 🆙 🔝 📌 📍 🏷️',
  },
  {
    key: 'party',
    label: '活動與慶祝',
    icon: '🎉',
    list: '🎉 🎊 🎈 🎁 🎂 🍰 🥂 🍻 🏆 🥇 🥈 🥉 🏅 🎖️ 🎫 🎟️ 🎪 🎭 🎨 🎬 🎤 🎧 🎵 🎶 🎸 🎹 🥁 🎮 🕹️ 👾 🎲 ♟️ 🧩 🃏 🀄 🎯 🎳 ⚽ 🏀 🏐 🏸 🏓 🎾 🏊 🚴 🧗 🏕️ 🎆 🎇 🧨',
  },
  {
    key: 'work',
    label: '工作與物品',
    icon: '💻',
    list: '💻 🖥️ ⌨️ 🖱️ 📱 📷 📸 🎥 📹 💡 🔦 🔧 🔨 🛠️ ⚙️ 🔩 🧰 🪛 🔌 🔋 📦 📮 📝 ✏️ 🖊️ 📒 📓 📚 📖 📄 📋 📁 📂 🗂️ 📅 📆 🗓️ 📊 📈 📉 🗒️ 📎 ✂️ 🔒 🔑 🧾 💰 💵 💳 🪙 🏦 🛒 🧳 🎒',
  },
  {
    key: 'food',
    label: '食物',
    icon: '🍔',
    list: '🍔 🍟 🍕 🌭 🥪 🌮 🍜 🍝 🍣 🍱 🍙 🍚 🍛 🥟 🍤 🍗 🍖 🥩 🥓 🍳 🥞 🧇 🥐 🍞 🧀 🥗 🍿 🍩 🍪 🍫 🍬 🍭 🍦 🍧 🍨 🧋 ☕ 🍵 🥤 🧃 🍺 🍷 🍹 🍎 🍉 🍓 🍌 🍇 🍍',
  },
  {
    key: 'place',
    label: '交通與地點',
    icon: '🚗',
    list: '🚗 🚕 🚌 🚐 🚚 🚲 🛵 🏍️ 🚆 🚄 🚇 ✈️ 🚀 🛸 🚢 ⛵ 🗺️ 🧭 🏠 🏡 🏢 🏫 🏨 🏪 🏯 🏰 ⛩️ 🗼 🌉 ⛺ 🏖️ 🏝️ 🏔️ ⛰️ 🌋 🗻 🏞️ 🌃 🌆 🌇 🎡 🎢 🎠',
  },
  {
    key: 'nature',
    label: '自然與天氣',
    icon: '🌙',
    list: '🌙 🌛 🌜 🌝 🌚 🌕 ⭐ ☀️ 🌤️ ⛅ 🌧️ ⛈️ 🌩️ ❄️ ☃️ 🌈 ☔ 💧 🌊 🌪️ 🌸 🌺 🌻 🌷 🌹 🍀 🌿 🌱 🌲 🌳 🍁 🍂 🌵 🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🐔 🐧 🐦 🦉 🦄 🐝 🦋 🐢 🐍 🐙 🐳 🐬 🦈 🐉',
  },
]

const RECENT_KEY = 'nightcastle.recentEmoji'

function getRecent(): string[] {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]') as string[]
  } catch {
    return []
  }
}

function pushRecent(e: string) {
  const next = [e, ...getRecent().filter((x) => x !== e)].slice(0, 24)
  localStorage.setItem(RECENT_KEY, JSON.stringify(next))
}

/** 在輸入框游標位置插入文字，回傳新內容，並把游標放到插入點之後 */
export function insertAtCursor(el: HTMLInputElement | HTMLTextAreaElement | null, value: string, text: string) {
  const start = el?.selectionStart ?? value.length
  const end = el?.selectionEnd ?? value.length
  const next = value.slice(0, start) + text + value.slice(end)
  if (el) {
    requestAnimationFrame(() => {
      el.focus()
      const pos = start + text.length
      el.setSelectionRange(pos, pos)
    })
  }
  return next
}

/** 分類與表情清單 */
export function EmojiPanel({ onPick }: { onPick: (emoji: string) => void }) {
  const [recent, setRecent] = useState<string[]>(getRecent)
  const [tab, setTab] = useState(recent.length ? 'recent' : groups[0].key)
  const pick = (e: string) => {
    pushRecent(e)
    setRecent(getRecent())
    onPick(e)
  }
  const list =
    tab === 'recent'
      ? recent
      : (groups
          .find((g) => g.key === tab)
          ?.list.split(' ')
          .filter(Boolean) ?? [])
  const title = tab === 'recent' ? '最近使用' : groups.find((g) => g.key === tab)?.label
  return (
    <>
      <div className="emoji-tabs">
        {recent.length > 0 && (
          <button
            type="button"
            className={tab === 'recent' ? 'on' : ''}
            title="最近使用"
            onClick={() => setTab('recent')}
          >
            🕘
          </button>
        )}
        {groups.map((g) => (
          <button
            key={g.key}
            type="button"
            className={tab === g.key ? 'on' : ''}
            title={g.label}
            onClick={() => setTab(g.key)}
          >
            {g.icon}
          </button>
        ))}
      </div>
      <div className="emoji-title muted small-text">{title}</div>
      <div className="emoji-grid">
        {list.map((e) => (
          <button key={e} type="button" className="emoji-cell" onClick={() => pick(e)} aria-label={e}>
            {e}
          </button>
        ))}
      </div>
    </>
  )
}

/** Emoji 選擇器按鈕。給 target 時會插在該輸入框游標的位置 */
export default function EmojiPicker({
  onPick,
  target,
  value,
  onInsert,
  size = 16,
  label = '插入表情符號',
}: {
  onPick?: (emoji: string) => void
  target?: RefObject<HTMLInputElement | HTMLTextAreaElement | null>
  value?: string
  onInsert?: (next: string) => void
  size?: number
  label?: string
}) {
  const pop = usePopover(320, 340)
  const pick = (e: string) => {
    onPick?.(e)
    if (onInsert) onInsert(insertAtCursor(target?.current ?? null, value ?? '', e))
  }

  return (
    <>
      <button
        ref={pop.anchor}
        type="button"
        className="icon-btn emoji-btn"
        aria-label={label}
        title={label}
        // 不搶走輸入框的焦點，才能插在游標位置
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => pop.setOpen((o) => !o)}
      >
        <Smile size={size} />
      </button>
      {pop.open && (
        <div
          ref={pop.panel}
          className="popover emoji-pop"
          style={pop.style}
          onMouseDown={(e) => e.preventDefault()}
          role="dialog"
          aria-label="選擇表情符號"
        >
          <EmojiPanel onPick={pick} />
        </div>
      )}
    </>
  )
}
