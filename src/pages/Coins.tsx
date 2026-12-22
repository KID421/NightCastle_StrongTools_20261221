import { useSearchParams } from 'react-router-dom'
import { Coins as CoinsIcon } from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import { supabase } from '../lib/supabase'
import { coinText, useCoinBalance } from '../lib/coins'
import { useUI } from '../lib/ui'
import { useShop, type LookKind, type ShopItem } from '../lib/shop'
import { useStreetLooks } from '../lib/streetLooks'
import QuestsTab from './coins/QuestsTab'
import ShopTab from './coins/ShopTab'
import BagTab from './coins/BagTab'
import ShopAdmin from './coins/ShopAdmin'

const tabs = { quests: '任務', shop: '商店', bag: '我的物品', admin: '管理' }
type Tab = keyof typeof tabs

/** 夜幣：賺（簽到與任務）和花（商店） */
export default function Coins() {
  const { profile } = useAuth()
  const me = profile!.id
  const name = profile!.display_name ?? '未命名'
  const { toast } = useUI()
  const [params, setParams] = useSearchParams()
  const { balance } = useCoinBalance(me)
  const { items, orders, error, reload } = useShop(me)
  const { looks, reload: reloadLooks } = useStreetLooks()

  const list = (Object.keys(tabs) as Tab[]).filter((t) => t !== 'admin' || profile!.role === 'admin')
  const tab = list.find((t) => t === params.get('tab')) ?? 'quests'

  const equip = async (kind: LookKind, item: ShopItem | null) => {
    const { error } = await supabase.rpc('shop_equip', { p_kind: kind, p_item: item?.id ?? null })
    if (error) return toast(error.message, 'error')
    void reloadLooks()
    toast(
      kind === 'decor'
        ? item
          ? `「${item.name}」已經擺到夜城街道`
          : '裝飾收起來了'
        : item
          ? `已換上「${item.name}」`
          : '已換回原本的樣子',
    )
  }

  return (
    <section className="page">
      <div className="page-head">
        <div>
          <h1>夜幣</h1>
          <p className="muted sub">簽到、做任務賺夜幣，到商店換造型和周邊</p>
        </div>
        <div className="me-coins">
          <strong>
            <CoinsIcon size={24} aria-label="我的夜幣" /> {balance === null ? '–' : coinText(balance)}
          </strong>
        </div>
      </div>
      <div className="seg coins-tabs">
        {list.map((t) => (
          <button key={t} className={tab === t ? 'on' : ''} onClick={() => setParams({ tab: t }, { replace: true })}>
            {tabs[t]}
          </button>
        ))}
      </div>

      {tab === 'quests' ? (
        <QuestsTab />
      ) : error ? (
        <p className="error">商店還沒啟用：{error}（請先執行 0039 的 SQL）</p>
      ) : !items ? (
        <div className="skeleton" style={{ height: 320 }} />
      ) : tab === 'shop' ? (
        <ShopTab items={items} orders={orders} balance={balance} name={name} onEquip={equip} onChanged={reload} />
      ) : tab === 'bag' ? (
        <BagTab items={items} orders={orders} look={looks.find((l) => l.user_id === me)} name={name} onEquip={equip} />
      ) : (
        <ShopAdmin items={items} onChanged={reload} />
      )}
    </section>
  )
}
