import type { BotChannel } from '../../lib/discordBot'

/** 挑文字頻道；讀不到清單時改成貼頻道 ID 或連結 */
export default function ChannelSelect({ channels, value, onChange }: { channels: BotChannel[] | null; value: string; onChange: (id: string) => void }) {
  if (!channels?.length)
    return <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={channels ? '貼上頻道 ID 或連結' : '讀取頻道中…'} />
  const parents = [...new Set(channels.map((c) => c.parent))]
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">選擇頻道</option>
      {parents.map((p) => (
        <optgroup key={p ?? ''} label={p ?? '沒有分類'}>
          {channels
            .filter((c) => c.parent === p)
            .map((c) => (
              <option key={c.id} value={c.id}>
                # {c.name}
              </option>
            ))}
        </optgroup>
      ))}
    </select>
  )
}
