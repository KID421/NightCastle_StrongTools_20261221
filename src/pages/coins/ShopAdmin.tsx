import { useCallback, useEffect, useState } from 'react'
import { Pencil, Plus } from 'lucide-react'
import { supabase, type Profile } from '../../lib/supabase'
import { coinText } from '../../lib/coins'
import { useUI } from '../../lib/ui'
import { useRealtime } from '../../lib/realtime'
import { shopKinds, type QuestSettings, type ShopItem, type ShopKind, type ShopOrder } from '../../lib/shop'
import Avatar from '../../components/Avatar'
import CoverPicker from '../../components/CoverPicker'
import Drawer from '../../components/Drawer'
import MdPreview from '../../components/MdPreview'

type Pending = ShopOrder & { buyer: Profile | null }

/** 商店管理（管理員）：周邊領取、商品、任務獎勵 */
export default function ShopAdmin({ items, onChanged }: { items: ShopItem[]; onChanged: () => void }) {
  const { toast, confirm } = useUI()
  const [pending, setPending] = useState<Pending[] | null>(null)
  const [editing, setEditing] = useState<Partial<ShopItem> | null>(null)

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('shop_orders')
      .select('*, buyer:profiles!shop_orders_user_id_fkey(*)')
      .eq('status', 'pending')
      .order('created_at')
    if (error) toast(error.message, 'error')
    else setPending(data as unknown as Pending[])
  }, [toast])
  useEffect(() => {
    void load()
  }, [load])
  useRealtime('coin_wallets', load) // 有人兌換時餘額會變動

  const handle = async (o: Pending, status: 'done' | 'cancelled') => {
    if (status === 'cancelled') {
      const ok = await confirm({
        title: `取消「${o.name}」的兌換？`,
        body: `會退回 ${coinText(o.price)} 夜幣給 ${o.buyer?.display_name ?? '對方'}，並通知對方。`,
        danger: true,
        okLabel: '取消兌換',
      })
      if (!ok) return
    }
    const { error } = await supabase.rpc('shop_handle', { p_order: o.id, p_status: status })
    if (error) toast(error.message, 'error')
    else toast(status === 'done' ? '已標記領取' : '已取消並退回夜幣')
    void load()
    onChanged()
  }

  const toggle = async (i: ShopItem) => {
    const { error } = await supabase.from('shop_items').update({ active: !i.active }).eq('id', i.id)
    if (error) toast(error.message, 'error')
    onChanged()
  }

  return (
    <>
      <div className="panel shop-section">
        <h3>待領取的周邊{pending && pending.length > 0 ? `（${pending.length}）` : ''}</h3>
        {pending?.length ? (
          <ul className="task-list">
            {pending.map((o) => (
              <li key={o.id} className="shop-pending">
                <Avatar profile={o.buyer} size={28} />
                <div className="coin-entry">
                  <span>{o.name}</span>
                  <small className="muted">
                    {o.buyer?.display_name ?? '未命名'} · {new Date(o.created_at).toLocaleDateString('zh-TW')} ·{' '}
                    {coinText(o.price)} 夜幣
                  </small>
                </div>
                <button className="ghost small" onClick={() => void handle(o, 'cancelled')}>
                  取消並退幣
                </button>
                <button className="small" onClick={() => void handle(o, 'done')}>
                  已領取
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="empty-state small">沒有等待領取的周邊</div>
        )}
      </div>

      <div className="panel shop-section">
        <div className="panel-head">
          <h3>商品</h3>
          <button className="small" onClick={() => setEditing({ kind: 'goods', active: true })}>
            <Plus size={14} /> 新增周邊或稱號
          </button>
        </div>
        <ul className="task-list">
          {items.map((i) => (
            <li key={i.id} className={i.active ? '' : 'shop-off'}>
              <div className="coin-entry">
                <span>{i.name}</span>
                <small className="muted">
                  {shopKinds[i.kind].label} · {coinText(i.price)} 夜幣 · 換出 {i.sold}
                  {i.stock !== null && ` / ${i.stock}`} 份
                </small>
              </div>
              <label className="switch" title={i.active ? '上架中' : '已下架'}>
                <input
                  type="checkbox"
                  aria-label={`${i.name} 上架`}
                  checked={i.active}
                  onChange={() => void toggle(i)}
                />
                <span />
              </label>
              <button className="icon-btn" aria-label={`編輯 ${i.name}`} onClick={() => setEditing(i)}>
                <Pencil size={15} />
              </button>
            </li>
          ))}
        </ul>
      </div>

      <QuestSettingsForm />

      {editing && (
        <ItemDrawer
          item={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            onChanged()
          }}
        />
      )}
    </>
  )
}

const digits = (s: string) => s.replace(/\D/g, '').slice(0, 7)

function ItemDrawer({ item, onClose, onSaved }: { item: Partial<ShopItem>; onClose: () => void; onSaved: () => void }) {
  const { toast, confirm } = useUI()
  const [kind, setKind] = useState<ShopKind>(item.kind ?? 'goods')
  const [name, setName] = useState(item.name ?? '')
  const [description, setDescription] = useState(item.description ?? '')
  const [photo, setPhoto] = useState(item.photo ?? null)
  const [price, setPrice] = useState(item.price ? String(item.price) : '')
  const [stock, setStock] = useState(item.stock?.toString() ?? '')
  const [perPerson, setPerPerson] = useState(item.id ? (item.per_person?.toString() ?? '') : '1')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const maxName = kind === 'title' ? 12 : 40

  const save = async () => {
    if (!name.trim()) return setError('請輸入名稱')
    if (!Number(price)) return setError('請輸入價格，至少 1 夜幣')
    if (Number(price) > 1_000_000) return setError('價格最多 1,000,000 夜幣')
    const row = {
      name: name.trim(),
      description: description.trim() || null,
      photo: kind === 'goods' ? photo : null,
      price: Number(price),
      stock: stock === '' ? null : Number(stock),
      per_person: kind === 'goods' && Number(perPerson) ? Number(perPerson) : null,
    }
    setSaving(true)
    const { error } = item.id
      ? await supabase.from('shop_items').update(row).eq('id', item.id)
      : await supabase.from('shop_items').insert({ ...row, kind })
    setSaving(false)
    if (error) return setError(error.message)
    toast(item.id ? '已更新商品' : '已上架')
    onSaved()
  }

  const remove = async () => {
    const ok = await confirm({ title: `刪除「${item.name}」？`, body: '刪除後無法復原。', danger: true, okLabel: '刪除' })
    if (!ok) return
    const { error } = await supabase.from('shop_items').delete().eq('id', item.id!)
    if (error) return setError(error.code === '23503' ? '已經有人換過，不能刪除，請改成下架' : error.message)
    toast('已刪除商品')
    onSaved()
  }

  return (
    <Drawer
      title={item.id ? '編輯商品' : '新增商品'}
      onClose={onClose}
      footer={
        <>
          {item.id && (kind === 'goods' || kind === 'title') && (
            <button className="ghost danger" onClick={() => void remove()}>
              刪除
            </button>
          )}
          <span style={{ flex: 1 }} />
          <button className="ghost" onClick={onClose}>
            取消
          </button>
          <button onClick={() => void save()} disabled={saving}>
            {saving ? '儲存中…' : '儲存'}
          </button>
        </>
      }
    >
      {!item.id && (
        <div className="seg wide">
          {(['goods', 'title'] as const).map((k) => (
            <button key={k} type="button" className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>
              {shopKinds[k].label}
            </button>
          ))}
        </div>
      )}
      {kind === 'goods' && (
        <CoverPicker value={photo} folder="shop" onChange={setPhoto} label="上傳周邊照片" aspect="4 / 3" />
      )}
      <div className="props">
        <span className="prop-label">名稱</span>
        <input
          aria-label="名稱"
          maxLength={maxName}
          placeholder={kind === 'title' ? '最多 12 個字' : '例：夜城貼紙'}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <span className="prop-label">價格</span>
        <input
          aria-label="價格"
          inputMode="numeric"
          placeholder="夜幣"
          value={price}
          onChange={(e) => setPrice(digits(e.target.value))}
        />
        <span className="prop-label">總數量</span>
        <input
          aria-label="總數量"
          inputMode="numeric"
          placeholder="空白＝不限量"
          value={stock}
          onChange={(e) => setStock(digits(e.target.value))}
        />
        {kind === 'goods' && (
          <>
            <span className="prop-label">每人最多</span>
            <input
              aria-label="每人最多幾份"
              inputMode="numeric"
              placeholder="空白＝不限"
              value={perPerson}
              onChange={(e) => setPerPerson(digits(e.target.value))}
            />
          </>
        )}
      </div>
      <span className="prop-label">說明</span>
      <textarea
        rows={3}
        aria-label="說明"
        maxLength={500}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
      />
      <MdPreview text={description} />
      {item.id && item.sold ? <p className="muted small-text">已換出 {item.sold} 份，總數量包含已換出的。</p> : null}
      {error && <p className="error">{error}</p>}
    </Drawer>
  )
}

const questFields: [keyof QuestSettings, string][] = [
  ['checkin', '每日簽到'],
  ['streak_bonus', '連續 7 天加送'],
  ['survey', '填一份問卷'],
  ['poll', '參加一次投票'],
  ['event', '參加一場活動'],
  ['sausage', '街道香腸任務'],
  ['sausage_goal', '香腸任務要吃幾根'],
  ['daily_cap', '每人每天上限'],
]

function QuestSettingsForm() {
  const { toast } = useUI()
  const [saved, setSaved] = useState<QuestSettings | null>(null)
  const [v, setV] = useState<QuestSettings | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    void supabase
      .from('quest_settings')
      .select(questFields.map(([k]) => k).join(', '))
      .maybeSingle()
      .then(({ data }) => {
        setSaved(data as unknown as QuestSettings | null)
        setV(data as unknown as QuestSettings | null)
      })
  }, [])
  if (!v || !saved) return null

  const need = v.checkin + Math.max(v.streak_bonus, v.survey, v.poll, v.event, v.sausage)
  const problem =
    v.checkin < 1
      ? '每日簽到至少 1 夜幣'
      : v.sausage_goal < 1 || v.sausage_goal > 100
        ? '香腸任務要在 1 到 100 根之間'
        : v.daily_cap < need
          ? `每天上限至少要 ${need}，才裝得下簽到加一項最大的獎勵`
          : null
  const dirty = questFields.some(([k]) => v[k] !== saved[k])

  const save = async () => {
    setSaving(true)
    const { error } = await supabase
      .from('quest_settings')
      .update({ ...v, updated_at: new Date().toISOString() })
      .eq('id', true)
    setSaving(false)
    if (error) return toast(error.message, 'error')
    setSaved(v)
    toast('已更新任務獎勵')
  }

  return (
    <div className="panel settings-block">
      <div className="settings-text">
        <strong>任務獎勵</strong>
        <small className="muted">單位是夜幣，獎勵填 0 就會關閉那項任務。修改後，還沒領的獎勵會照新的數字發。</small>
      </div>
      <div className="coin-defaults quest-settings">
        {questFields.map(([k, label]) => (
          <label key={k}>
            <span className="muted">{label}</span>
            <input
              inputMode="numeric"
              value={v[k]}
              onChange={(e) => setV({ ...v, [k]: Math.min(k === 'daily_cap' ? 100_000 : 10_000, Number(digits(e.target.value))) })}
            />
          </label>
        ))}
      </div>
      {problem && <p className="error small-text">{problem}</p>}
      <div>
        <button onClick={() => void save()} disabled={!dirty || saving || !!problem}>
          {saving ? '儲存中…' : '儲存'}
        </button>
      </div>
    </div>
  )
}
