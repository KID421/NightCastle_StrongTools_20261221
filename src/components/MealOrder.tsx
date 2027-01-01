import { useCallback, useEffect, useState } from 'react'
import { Minus, Plus, UtensilsCrossed } from 'lucide-react'
import { formatDateTime, twd } from '../lib/date'
import { itemLabel, loadMealMenu, mealBill, menuSections, orderTotal, placeMealOrder, type MealMenu } from '../lib/meals'
import { useUI } from '../lib/ui'
import Drawer from './Drawer'
import MentionText from './MentionText'
import MdPreview from './MdPreview'

/** 「我的報名」裡的點餐：自己點了什麼、多少錢，按鈕打開菜單。活動沒有點餐時不顯示 */
export default function MealOrder({ token, paid }: { token: string; paid: number }) {
  const [menu, setMenu] = useState<MealMenu | null>(null)
  const [open, setOpen] = useState(false)
  const load = useCallback(
    // 讀不到就不顯示這一塊，不影響票券
    () => loadMealMenu(token).then(setMenu, () => setMenu(null)),
    [token],
  )
  useEffect(() => {
    void load()
  }, [load])

  if (!menu) return null
  const lines = menu.items.filter((i) => menu.order[i.id])
  if (!menu.open && !lines.length && !menu.updated_at) return null
  const own = lines.some((i) => menu.order[i.id] > (menu.plan?.includes(i.id) ? 1 : 0))
  return (
    <section className="reg-info meal-mine">
      <strong>
        <UtensilsCrossed size={15} /> {own || !menu.open ? '我的點餐' : '可以點餐了'}
      </strong>
      {lines.length > 0 && (
        <>
          <ul className="meal-lines">
            {lines.map((i) => (
              <li key={i.id}>
                <span>
                  {itemLabel(i)} × {menu.order[i.id]} {menu.plan?.includes(i.id) && <small className="tag">報名方案</small>}
                </span>
                <span>{twd(i.price * menu.order[i.id])}</span>
              </li>
            ))}
          </ul>
          {menu.order_note && <span className="muted">備註：{menu.order_note}</span>}
          <MealSum menu={menu} order={menu.order} paid={paid} />
        </>
      )}
      {!lines.length && Boolean(menu.minimum) && <span className="warn-text small-text">每人低消 {twd(menu.minimum!)}，不含暢飲方案</span>}
      <span className="muted small-text">
        {menu.open
          ? menu.deadline
            ? `${formatDateTime(menu.deadline)} 前都可以更改`
            : '截止前都可以更改'
          : '點餐已截止，要更改請聯絡主辦單位'}
      </span>
      {menu.open && (
        <button className={own ? 'ghost' : ''} onClick={() => setOpen(true)}>
          {own ? '更改點餐' : '看菜單並點餐'}
        </button>
      )}
      {open && (
        <MealDrawer
          token={token}
          paid={paid}
          title="點餐"
          onClose={() => setOpen(false)}
          onSaved={(m) => {
            setMenu(m)
            setOpen(false)
          }}
        />
      )}
    </section>
  )
}

/** 餐費明細：原價、報名費折抵、實際要付。paid 是已經付的報名費，不能折抵時用來說明 */
function MealSum({ menu, order, paid }: { menu: MealMenu; order: Record<string, number>; paid: number }) {
  const { credit } = menu
  const { total, full, used, due, short } = mealBill(
    menu.items.filter((i) => order[i.id]).map((item) => ({ item, qty: order[item.id] })),
    credit,
    menu.minimum,
  )
  return (
    <div className="meal-sum">
      <dl>
        <dt>原價</dt>
        <dd>{twd(total)}</dd>
        {credit > 0 && (
          <>
            <dt>報名費折抵</dt>
            <dd className={used ? 'pos' : ''}>{used ? `−${twd(used)}` : twd(0)}</dd>
          </>
        )}
        <dt className="due">實際要付</dt>
        <dd className="due">{twd(due)}</dd>
      </dl>
      {credit > 0 && full > 0 && <small className="muted">暢飲方案 {twd(full)} 不能用報名費折抵</small>}
      {short > 0 && (
        <small className="warn-text">
          低消 {twd(menu.minimum!)}（不含暢飲方案），還差 {twd(short)}
        </small>
      )}
      {!short && credit > used && <small className="muted">報名費還可以折抵 {twd(credit - used)}</small>}
      {!credit && paid > 0 && <small className="muted">這場活動的報名費不折抵餐費</small>}
    </div>
  )
}

const NoOffset = () => <small className="tag">報名費不折抵</small>

/** 菜單與數量。報名者自己點，或夥伴在活動專案幫忙修改 */
export function MealDrawer({
  token,
  paid,
  title,
  onClose,
  onSaved,
}: {
  token: string
  /** 已經付的報名費 */
  paid: number
  title: string
  onClose: () => void
  onSaved: (menu: MealMenu | null) => void
}) {
  const { toast, confirm } = useUI()
  const [menu, setMenu] = useState<MealMenu | null>(null)
  const [order, setOrder] = useState<Record<string, number>>({})
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    loadMealMenu(token).then(
      (m) => {
        if (!m) return setError('目前不能點餐')
        setMenu(m)
        setOrder(m.order)
        setNote(m.order_note)
      },
      (e: Error) => setError(e.message),
    )
  }, [token])

  const picked = menu?.items.filter((i) => order[i.id]) ?? []
  const count = picked.reduce((s, i) => s + order[i.id], 0)
  const total = menu ? orderTotal(menu.items, order) : 0
  const dirty = Boolean(menu && (note.trim() !== menu.order_note || menu.items.some((i) => (order[i.id] ?? 0) !== (menu.order[i.id] ?? 0))))
  const planned = menu?.plan?.length ?? 0
  const planItems = menu?.items.filter((i) => menu.plan?.includes(i.id)) ?? []
  const own = count - planned
  const had = Boolean(menu && Object.values(menu.order).reduce((s, n) => s + n, 0) > planned)

  const close = async () => {
    if (busy) return
    if (dirty && !(await confirm({ title: '還沒送出點餐', body: '離開的話，剛才的更改不會保留。', okLabel: '離開', danger: true }))) return
    onClose()
  }
  /** 報名方案帶入的一份不能拿掉 */
  const least = (id: string) => (menu?.plan?.includes(id) ? 1 : 0)
  const change = (id: string, by: number) =>
    setOrder((o) => {
      const { [id]: n = 0, ...rest } = o
      const next = Math.max(least(id), Math.min(99, n + by))
      return next ? { ...rest, [id]: next } : rest
    })

  const send = async () => {
    if (!own && had && !(await confirm({ title: '取消全部點餐？', body: planned ? '送出後只會留下報名方案。' : '送出後這份點餐會清空。', okLabel: '清空點餐', danger: true }))) return
    setBusy(true)
    setError('')
    try {
      const m = await placeMealOrder(token, order, menu?.plan ?? [], note, total)
      toast(own ? `已送出點餐，餐費 ${twd(total)}` : had ? '已清空點餐' : '已儲存備註')
      onSaved(m)
    } catch (e) {
      // 可能是菜單剛改過：換成最新的菜單，保留已經選的數量
      setError((e as Error).message)
      const m = await loadMealMenu(token).catch(() => null)
      if (m) {
        setMenu(m)
        const max = (id: string) => {
          const i = m.items.find((x) => x.id === id)
          return !i ? 0 : i.available ? 99 : (m.order[id] ?? 0)
        }
        const wasPlan = menu?.plan ?? []
        setOrder((o) => {
          const next: Record<string, number> = {}
          // 舊方案帶入的那一份不留；新方案的補上
          for (const [id, n] of Object.entries(o)) next[id] = wasPlan.includes(id) && !m.plan?.includes(id) ? n - 1 : n
          for (const id of m.plan ?? []) next[id] = Math.max(1, next[id] ?? 0)
          return Object.fromEntries(Object.entries(next).flatMap(([id, n]) => (Math.min(n, max(id)) > 0 ? [[id, Math.min(n, max(id))]] : [])))
        })
      }
    }
    setBusy(false)
  }

  return (
    <Drawer
      title={title}
      onClose={() => void close()}
      footer={
        menu && (
          <div className="meal-foot">
            {error && <p className="error">{error}</p>}
            <div>
              <MealSum menu={menu} order={order} paid={paid} />
              <button disabled={busy || !dirty} onClick={send}>
                {busy ? '送出中…' : own ? `送出（${count} 份）` : had ? '清空點餐' : '送出點餐'}
              </button>
            </div>
          </div>
        )
      }
    >
      {!menu && (error ? <p className="error">{error}</p> : <div className="skeleton" style={{ height: 240 }} />)}
      {menu && (
        <>
          {menu.note && <MentionText className="meal-note" text={menu.note} onTagClick={null} />}
          {planned > 0 && (
            <section className="meal-section">
              <h3>
                報名時選的方案 {menu.credit > 0 && planItems.every((i) => i.offsettable === false) && <NoOffset />}
              </h3>
              <ul className="meal-lines">
                {planItems.map((i) => (
                    <li key={i.id}>
                      <span>
                        {itemLabel(i)} {i.note && <small className="tag">{i.note}</small>}
                      </span>
                      <span>{twd(i.price)}</span>
                    </li>
                  ))}
              </ul>
            </section>
          )}
          {menu.items.length === 0 && <div className="empty-state small">菜單還沒有餐點</div>}
          {menuSections(menu.items.filter((i) => i.available || (menu.order[i.id] ?? 0) > least(i.id))).map((s) => (
            <section key={s.category} className="meal-section">
              <h3>
                {s.category} {menu.credit > 0 && s.dishes.every((d) => d.options.every((i) => i.offsettable === false)) && <NoOffset />}
              </h3>
              {s.dishes.map((d) => (
                <div key={d.name} className="meal-dish">
                  <div className="meal-name">
                    <strong>{d.name}</strong>
                    {d.options[0].note && <small className="tag">{d.options[0].note}</small>}
                  </div>
                  {d.options.map((i) => {
                    const n = order[i.id] ?? 0
                    const max = i.available ? 99 : (menu.order[i.id] ?? 0)
                    return (
                      <div key={i.id} className="meal-option">
                        <span>
                          {twd(i.price)} {i.unit && <small className="muted">/ {i.unit}</small>}
                          {!i.available && <small className="warn-text">（已停止點餐）</small>}
                        </span>
                        <span className={`meal-qty ${n ? 'on' : ''}`}>
                          {n > 0 && (
                            <>
                              <button type="button" className="ghost" disabled={n <= least(i.id)} aria-label={`${itemLabel(i)}少一份`} onClick={() => change(i.id, -1)}>
                                <Minus size={15} />
                              </button>
                              <b aria-live="polite">{n}</b>
                            </>
                          )}
                          <button type="button" className="ghost" aria-label={`${itemLabel(i)}加一份`} disabled={n >= max} onClick={() => change(i.id, 1)}>
                            <Plus size={15} />
                          </button>
                        </span>
                      </div>
                    )
                  })}
                </div>
              ))}
            </section>
          ))}
          <label className="meal-section">
            <h3>備註</h3>
            <textarea rows={2} maxLength={200} placeholder="例如：不要辣、對蝦過敏" value={note} onChange={(e) => setNote(e.target.value)} />
            <MdPreview text={note} />
          </label>
        </>
      )}
    </Drawer>
  )
}
