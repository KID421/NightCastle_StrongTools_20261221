import { Link } from 'react-router-dom'
import type { MemberLook } from '../../lib/streetLooks'
import { coinText } from '../../lib/coins'
import { orderLabels, shopKinds, type LookKind, type ShopItem, type ShopOrder } from '../../lib/shop'
import ItemPreview from './ItemPreview'

const kinds: LookKind[] = ['skin', 'title', 'decor']
const wear: Record<LookKind, { on: string; off: string; now: string }> = {
  skin: { on: '換上', off: '換回原味', now: '使用中' },
  title: { on: '使用', off: '取消稱號', now: '使用中' },
  decor: { on: '擺出來', off: '收起來', now: '擺在街上' },
}

/** 我的物品：換造型、稱號、擺裝飾，以及周邊的領取狀態 */
export default function BagTab({
  items,
  orders,
  look,
  name,
  onEquip,
}: {
  items: ShopItem[]
  orders: ShopOrder[]
  look: MemberLook | undefined
  name: string
  onEquip: (kind: LookKind, item: ShopItem | null) => void
}) {
  const owned = items.filter((i) => orders.some((o) => o.item_id === i.id && o.status === 'owned'))
  const goods = orders.filter((o) => o.kind === 'goods')
  const isOn = (i: ShopItem) => (i.kind === 'title' ? look?.title === i.name : look?.[i.kind as 'skin' | 'decor'] === i.code)

  if (!owned.length && !goods.length)
    return (
      <div className="empty-state">
        還沒有東西，<Link to="/coins?tab=shop">去商店逛逛</Link>
      </div>
    )

  return (
    <>
      {goods.length > 0 && (
        <div className="panel shop-section">
          <h3>周邊兌換</h3>
          <ul className="task-list">
            {goods.map((o) => (
              <li key={o.id}>
                <div className="coin-entry">
                  <span>{o.name}</span>
                  <small className="muted">
                    {new Date(o.created_at).toLocaleDateString('zh-TW')} · {coinText(o.price)} 夜幣
                  </small>
                </div>
                <span className={`chip ${o.status === 'pending' ? 'due today' : ''}`}>{orderLabels[o.status]}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {kinds.map((k) => {
        const list = owned.filter((i) => i.kind === k)
        if (!list.length) return null
        const any = list.some(isOn)
        return (
          <section key={k} className="shop-section">
            <div className="panel-head">
              <h3>{shopKinds[k].label}</h3>
              {any && (
                <button className="ghost small" onClick={() => onEquip(k, null)}>
                  {wear[k].off}
                </button>
              )}
            </div>
            {k === 'decor' && any && (
              <p className="muted small-text">
                想換位置的話，在 <Link to="/street">夜城街道</Link> 走到定點，按「裝飾搬到這裡」。
              </p>
            )}
            <div className="shop-grid">
              {list.map((i) => (
                <article key={i.id} className={`shop-card ${isOn(i) ? 'on' : ''}`}>
                  <ItemPreview item={i} name={name} />
                  <strong>{i.name}</strong>
                  <button className="shop-buy ghost" disabled={isOn(i)} onClick={() => onEquip(k, i)}>
                    {isOn(i) ? wear[k].now : wear[k].on}
                  </button>
                </article>
              ))}
            </div>
          </section>
        )
      })}
    </>
  )
}
