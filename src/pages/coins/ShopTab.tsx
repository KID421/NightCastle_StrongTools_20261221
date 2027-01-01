import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { coinText } from '../../lib/coins'
import { useUI } from '../../lib/ui'
import { shopKinds, type LookKind, type ShopItem, type ShopKind, type ShopOrder } from '../../lib/shop'
import ItemPreview from './ItemPreview'
import MentionText from '../../components/MentionText'

export default function ShopTab({
  items,
  orders,
  balance,
  name,
  onEquip,
  onChanged,
}: {
  items: ShopItem[]
  orders: ShopOrder[]
  balance: number | null
  name: string
  onEquip: (kind: LookKind, item: ShopItem) => void
  onChanged: () => void
}) {
  const { toast, confirm } = useUI()
  const [busy, setBusy] = useState(false)
  const bought = (id: string) => orders.filter((o) => o.item_id === id && o.status !== 'cancelled').length

  const buy = async (i: ShopItem) => {
    const ok = await confirm({
      title: `用 ${coinText(i.price)} 夜幣換「${i.name}」？`,
      body:
        i.kind === 'goods'
          ? '換了之後會通知管理員，請和管理員約時間領取。'
          : '換了就會一直保留，不能退換。',
      okLabel: '兌換',
    })
    if (!ok) return
    setBusy(true)
    const { error } = await supabase.rpc('shop_buy', { p_item: i.id, p_price: i.price })
    setBusy(false)
    onChanged()
    if (error) return toast(error.message, 'error')
    if (i.kind === 'goods') return toast(`已兌換「${i.name}」，請找管理員領取`)
    const kind = i.kind
    toast(`已兌換「${i.name}」`, 'success', {
      label: kind === 'decor' ? '擺到街上' : '馬上換上',
      run: () => onEquip(kind, i),
    })
  }

  const shown = items.filter((i) => i.active)
  if (!shown.length) return <div className="empty-state">商店還沒有商品</div>

  return (
    <>
      {(Object.keys(shopKinds) as ShopKind[]).map((k) => {
        const list = shown.filter((i) => i.kind === k)
        if (!list.length) return null
        return (
          <section key={k} className="shop-section">
            <h3>{shopKinds[k].label}</h3>
            <p className="muted small-text">{shopKinds[k].hint}</p>
            <div className="shop-grid">
              {list.map((i) => {
                const mine = bought(i.id)
                const left = i.stock === null ? null : Math.max(0, i.stock - i.sold)
                const owned = i.kind !== 'goods' && mine > 0
                const limit = i.kind === 'goods' && i.per_person !== null && mine >= i.per_person
                const short = balance !== null && balance < i.price
                return (
                  <article key={i.id} className="shop-card">
                    <ItemPreview item={i} name={name} />
                    <strong>{i.name}</strong>
                    {i.description && i.kind !== 'title' && <MentionText className="muted small-text" text={i.description} onTagClick={null} />}
                    {left !== null && left > 0 && <small className="muted">剩 {left} 份</small>}
                    <button
                      className={`shop-buy ${owned || limit || left === 0 || short ? 'ghost' : ''}`}
                      disabled={busy || owned || limit || left === 0 || short}
                      onClick={() => void buy(i)}
                    >
                      {owned
                        ? '已擁有'
                        : limit
                          ? '已達兌換上限'
                          : left === 0
                            ? '賣完了'
                            : short
                              ? `${coinText(i.price)}，還差 ${coinText(i.price - balance!)}`
                              : `${coinText(i.price)} 夜幣`}
                    </button>
                  </article>
                )
              })}
            </div>
          </section>
        )
      })}
    </>
  )
}
