import { useState, type FormEvent } from 'react'
import { Plus, X } from 'lucide-react'
import CoverPicker from './CoverPicker'
import { cleanUrl } from '../lib/works'
import { MAX_GAMES, MAX_LINES, MAX_LINKS, npcLooks, propNames, themeNames, type Floor, type FloorDraft, type FloorGame } from '../lib/streetFloors'
import type { ThemeKey } from '../lib/streetRoom'
import MdPreview from './MdPreview'

const https = (url: string, label: string) => {
  const u = cleanUrl(url, label)
  if (u && !u.startsWith('https://')) throw new Error(`${label}要以 https:// 開頭`)
  return u ?? ''
}

/** 布置開發大樓的一層樓 */
export default function StreetFloorForm({
  floor,
  owner,
  onSave,
  onLeave,
  onClose,
}: {
  /** null＝第一次認領 */
  floor: Floor | null
  owner: string
  onSave: (draft: FloorDraft) => Promise<void>
  onLeave: () => Promise<void>
  onClose: () => void
}) {
  const [f, setF] = useState<FloorDraft>(() => ({
    name: floor?.name ?? '',
    intro: floor?.intro ?? '',
    theme: floor?.theme ?? 'wood',
    props: [floor?.props[0] ?? 'plant', floor?.props[1] ?? 'arcade'],
    games: floor?.games ?? [{ title: '', text: '', image: null, url: '' }],
    links: floor?.links ?? [],
    npc: floor ? floor.npc : { look: 'host', name: '', lines: [''] },
  }))
  const [busy, setBusy] = useState(false)
  const [sure, setSure] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = <K extends keyof FloorDraft>(k: K, v: FloorDraft[K]) => setF((o) => ({ ...o, [k]: v }))
  const setGame = (i: number, patch: Partial<FloorGame>) => setF((o) => ({ ...o, games: o.games.map((g, n) => (n === i ? { ...g, ...patch } : g)) }))
  const setLink = (i: number, patch: Partial<{ title: string; url: string }>) => set('links', f.links.map((l, n) => (n === i ? { ...l, ...patch } : l)))
  const npc = f.npc

  const run = async (job: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await job()
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }
  const save = (e: FormEvent) => {
    e.preventDefault()
    void run(async () => {
      const games = f.games.filter((g) => g.title.trim() || g.text.trim() || g.image || g.url.trim()).map((g) => ({ ...g, url: https(g.url, '遊戲連結') }))
      if (games.some((g) => !g.title.trim())) throw new Error('請填寫遊戲名稱')
      const links = f.links.filter((l) => l.title.trim() || l.url.trim()).map((l) => ({ title: l.title.trim(), url: https(l.url, '連結') }))
      if (links.some((l) => !l.title || !l.url)) throw new Error('連結的標題和網址都要填')
      const lines = npc?.lines.map((t) => t.trim()).filter(Boolean) ?? []
      await onSave({ ...f, games, links, npc: npc && { ...npc, name: npc.name.trim() || '管理員', lines: lines.length ? lines : ['歡迎光臨！'] } })
    })
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <form className="modal spot-form" role="dialog" aria-label="布置樓層" onMouseDown={(e) => e.stopPropagation()} onSubmit={save}>
        <h2>{floor ? `布置 ${floor.floor} 樓` : '認領一層樓'}</h2>
        <div className="spot-form-row">
          <label>
            招牌（工作室或你的名字）
            <input required value={f.name} maxLength={16} onChange={(e) => set('name', e.target.value)} />
          </label>
          <label>
            風格
            <select value={f.theme} onChange={(e) => set('theme', e.target.value as ThemeKey)}>
              {(Object.keys(themeNames) as ThemeKey[]).map((t) => (
                <option key={t} value={t}>
                  {themeNames[t]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label>
          介紹
          <textarea rows={2} value={f.intro} maxLength={500} onChange={(e) => set('intro', e.target.value)} />
          <MdPreview text={f.intro} />
        </label>
        <div className="spot-form-row">
          {['左邊的擺設', '右邊的擺設'].map((label, i) => (
            <label key={label}>
              {label}
              <select value={f.props[i]} onChange={(e) => set('props', f.props.map((p, n) => (n === i ? e.target.value : p)))}>
                {Object.entries(propNames).map(([k, name]) => (
                  <option key={k} value={k}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>

        <fieldset>
          <legend>遊戲宣傳（牆上的海報，最多 {MAX_GAMES} 款）</legend>
          {f.games.map((g, i) => (
            <div className="floor-game-form" key={i}>
              <CoverPicker value={g.image} folder={`tower/${owner}`} label="海報圖片" onChange={(image) => setGame(i, { image })} />
              <div>
                <div className="spot-form-row">
                  <input aria-label="遊戲名稱" placeholder="遊戲名稱" value={g.title} maxLength={30} onChange={(e) => setGame(i, { title: e.target.value })} />
                  <button type="button" className="icon-btn" aria-label="移除這款遊戲" onClick={() => set('games', f.games.filter((_, n) => n !== i))}>
                    <X size={15} />
                  </button>
                </div>
                <textarea aria-label="遊戲介紹" placeholder="一兩句介紹" rows={2} value={g.text} maxLength={300} onChange={(e) => setGame(i, { text: e.target.value })} />
                <MdPreview text={g.text} />
                <input aria-label="遊戲連結" placeholder="https://…（itch.io、Steam…）" value={g.url} maxLength={300} onChange={(e) => setGame(i, { url: e.target.value })} />
              </div>
            </div>
          ))}
          {f.games.length < MAX_GAMES && (
            <button type="button" className="ghost small" onClick={() => set('games', [...f.games, { title: '', text: '', image: null, url: '' }])}>
              <Plus size={13} /> 加一款遊戲
            </button>
          )}
        </fieldset>

        <fieldset>
          <legend>連結（Discord、社群、募資頁…）</legend>
          {f.links.map((l, i) => (
            <div className="spot-form-row" key={i}>
              <input aria-label="標題" placeholder="標題" value={l.title} maxLength={40} onChange={(e) => setLink(i, { title: e.target.value })} />
              <input aria-label="網址" placeholder="https://…" value={l.url} maxLength={300} onChange={(e) => setLink(i, { url: e.target.value })} />
              <button type="button" className="icon-btn" aria-label="移除" onClick={() => set('links', f.links.filter((_, n) => n !== i))}>
                <X size={15} />
              </button>
            </div>
          ))}
          {f.links.length < MAX_LINKS && (
            <button type="button" className="ghost small" onClick={() => set('links', [...f.links, { title: '', url: '' }])}>
              <Plus size={13} /> 加一個連結
            </button>
          )}
        </fieldset>

        <fieldset>
          <legend>NPC（訪客可以跟他說話，每次隨機說一句）</legend>
          <div className="spot-form-row">
            <label>
              外型
              <select
                value={npc?.look ?? ''}
                onChange={(e) => set('npc', e.target.value ? { look: e.target.value, name: npc?.name ?? '', lines: npc?.lines ?? [''] } : null)}
              >
                <option value="">不放</option>
                {Object.entries(npcLooks).map(([k, name]) => (
                  <option key={k} value={k}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            {npc && (
              <label>
                名字
                <input value={npc.name} maxLength={12} placeholder="管理員" onChange={(e) => set('npc', { ...npc, name: e.target.value })} />
              </label>
            )}
          </div>
          {npc?.lines.map((t, i) => (
            <div className="spot-form-row" key={i}>
              <input
                aria-label={`第 ${i + 1} 句`}
                placeholder="歡迎光臨！"
                value={t}
                maxLength={60}
                onChange={(e) => set('npc', { ...npc, lines: npc.lines.map((x, n) => (n === i ? e.target.value : x)) })}
              />
              {npc.lines.length > 1 && (
                <button type="button" className="icon-btn" aria-label="移除這句" onClick={() => set('npc', { ...npc, lines: npc.lines.filter((_, n) => n !== i) })}>
                  <X size={15} />
                </button>
              )}
            </div>
          ))}
          {npc && npc.lines.length < MAX_LINES && (
            <button type="button" className="ghost small" onClick={() => set('npc', { ...npc, lines: [...npc.lines, ''] })}>
              <Plus size={13} /> 多一句話
            </button>
          )}
        </fieldset>

        {error && <p className="error">{error}</p>}
        <div className="modal-actions">
          {floor && (
            <button type="button" className="ghost danger" disabled={busy} onClick={() => (sure ? void run(onLeave) : setSure(true))}>
              {sure ? '再按一次就清空並退租' : '退租'}
            </button>
          )}
          <span style={{ flex: 1 }} />
          <button type="button" className="ghost" onClick={onClose}>
            取消
          </button>
          <button disabled={busy}>{busy ? '儲存中…' : '儲存'}</button>
        </div>
      </form>
    </div>
  )
}
