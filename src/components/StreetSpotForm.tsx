import { useState, type FormEvent } from 'react'
import { Plus, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useUI } from '../lib/ui'
import { audienceNames, feedNames, zoneNames, type Feed, type SpotAudience, type StreetSpot } from '../lib/streetSpots'
import { zoneInfo, type Zone } from '../lib/streetZones'
import MdPreview from './MdPreview'

/** 管理員新增或修改街上的佈告欄 */
export default function StreetSpotForm({ spot, spots, onSaved, onClose }: { spot: StreetSpot | null; spots: StreetSpot[]; onSaved: () => void; onClose: () => void }) {
  const { toast } = useUI()
  const signOf = (z: Zone) => spots.find((s) => s.zone === z)?.zone_name ?? ''
  const [f, setF] = useState(() => ({
    zone: spot?.zone ?? ('plaza' as Zone),
    zone_name: spot?.zone_name ?? signOf('plaza'),
    sort: spot?.sort ?? 99,
    emoji: spot?.emoji ?? '📌',
    name: spot?.name ?? '',
    intro: spot?.intro ?? '',
    url: spot?.own_url ?? '',
    feed: spot?.feed ?? ('none' as Feed),
    audience: spot?.audience ?? ('auto' as SpotAudience),
    links: spot?.links ?? [],
  }))
  const [busy, setBusy] = useState(false)
  const [sure, setSure] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((o) => ({ ...o, [k]: v }))
  const setLink = (i: number, patch: Partial<{ title: string; url: string }>) => set('links', f.links.map((l, n) => (n === i ? { ...l, ...patch } : l)))

  const save = async (e: FormEvent) => {
    e.preventDefault()
    const links = f.links.map((l) => ({ title: l.title.trim(), url: l.url.trim() })).filter((l) => l.title)
    const others = spots.filter((s) => s.zone === f.zone && s.id !== spot?.id).length
    if (others >= zoneInfo(f.zone).slots.length) return setError(`這一區最多放 ${zoneInfo(f.zone).slots.length} 個，請換一區`)
    if ([f.url.trim(), ...links.map((l) => l.url)].some((u) => u && !u.startsWith('https://'))) return setError('連結要以 https:// 開頭')
    setBusy(true)
    const row = { ...f, emoji: f.emoji.trim() || '📌', name: f.name.trim(), zone_name: f.zone_name.trim(), url: f.url.trim() || null, links }
    const { error } = spot
      ? await supabase.from('street_spots').update(row).eq('id', spot.id)
      : await supabase.from('street_spots').insert(row)
    // 一區只有一塊招牌
    if (!error) await supabase.from('street_spots').update({ zone_name: row.zone_name }).eq('zone', row.zone).neq('zone_name', row.zone_name)
    setBusy(false)
    if (error) return setError(error.code === '23505' ? '這一區已經有同名的佈告欄' : error.code === '23514' ? '請先執行 0065_street_homes 的 SQL' : error.message)
    toast('佈告欄更新了')
    onSaved()
  }
  const remove = async () => {
    if (!sure) return setSure(true)
    setBusy(true)
    const { error } = await supabase.from('street_spots').delete().eq('id', spot!.id)
    setBusy(false)
    if (error) return setError(error.message)
    toast('佈告欄拆掉了')
    onSaved()
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <form className="modal spot-form" role="dialog" aria-label="編輯佈告欄" onMouseDown={(e) => e.stopPropagation()} onSubmit={(e) => void save(e)}>
        <h2>{spot ? '編輯佈告欄' : '新增佈告欄'}</h2>
        <div className="spot-form-row">
          <label className="narrow">
            表情
            <input value={f.emoji} maxLength={8} onChange={(e) => set('emoji', e.target.value)} />
          </label>
          <label>
            名稱（和 Discord 頻道一樣，才能自動對應連結）
            <input required value={f.name} maxLength={40} onChange={(e) => set('name', e.target.value)} />
          </label>
        </div>
        <div className="spot-form-row">
          <label>
            放在哪裡
            <select
              value={f.zone}
              onChange={(e) => {
                const zone = e.target.value as Zone
                setF((o) => ({ ...o, zone, zone_name: signOf(zone) || o.zone_name }))
              }}
            >
              {(Object.keys(zoneNames) as Zone[]).map((z) => (
                <option key={z} value={z}>
                  {zoneNames[z]}
                </option>
              ))}
            </select>
          </label>
          <label>
            那一區的招牌
            <input required value={f.zone_name} maxLength={12} onChange={(e) => set('zone_name', e.target.value)} />
          </label>
        </div>
        <label>
          介紹
          <textarea rows={3} value={f.intro} maxLength={500} onChange={(e) => set('intro', e.target.value)} />
          <MdPreview text={f.intro} />
        </label>
        <fieldset>
          <legend>精選（例如值得看的討論串）</legend>
          {f.links.map((l, i) => (
            <div className="spot-form-row" key={i}>
              <input aria-label="標題" placeholder="標題" value={l.title} maxLength={60} onChange={(e) => setLink(i, { title: e.target.value })} />
              <input aria-label="連結" placeholder="https://…（空白＝開啟頻道）" value={l.url} maxLength={300} onChange={(e) => setLink(i, { url: e.target.value })} />
              <button type="button" className="icon-btn" aria-label="移除" onClick={() => set('links', f.links.filter((_, n) => n !== i))}>
                <X size={15} />
              </button>
            </div>
          ))}
          {f.links.length < 8 && (
            <button type="button" className="ghost small" onClick={() => set('links', [...f.links, { title: '', url: '' }])}>
              <Plus size={13} /> 加一個
            </button>
          )}
        </fieldset>
        <div className="spot-form-row">
          <label>
            顯示平台資訊
            <select value={f.feed} onChange={(e) => set('feed', e.target.value as Feed)}>
              {(Object.keys(feedNames) as Feed[]).map((k) => (
                <option key={k} value={k}>
                  {feedNames[k]}
                </option>
              ))}
            </select>
          </label>
          <label>
            誰看得到
            <select value={f.audience} onChange={(e) => set('audience', e.target.value as SpotAudience)}>
              {(Object.keys(audienceNames) as SpotAudience[]).map((k) => (
                <option key={k} value={k}>
                  {audienceNames[k]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label>
          自訂連結（空白＝用同步到的 Discord 頻道）
          <input value={f.url} maxLength={300} placeholder="https://discord.com/channels/…" onChange={(e) => set('url', e.target.value)} />
        </label>
        {error && <p className="error">{error}</p>}
        <div className="modal-actions">
          {spot && (
            <button type="button" className="ghost danger" disabled={busy} onClick={() => void remove()}>
              {sure ? '再按一次就拆掉' : '拆掉'}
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
