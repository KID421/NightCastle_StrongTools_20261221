import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Copy, Pencil, Plus, Trash2 } from 'lucide-react'
import { supabase, type Project, type RegQuestion } from '../../lib/supabase'
import {
  addMenuItem, deleteMenuItem, itemLabel, kitchenText, loadMeals, mealStats, menuSections, peopleText, saveMenuItem, setOffsettable,
  type MealReg, type MenuDraft, type MenuItem, type StaffItem,
} from '../../lib/meals'
import { formatDateTime, toLocalInput, twd } from '../../lib/date'
import { useRealtime } from '../../lib/realtime'
import { useUI } from '../../lib/ui'
import { MealDrawer } from '../../components/MealOrder'
import MentionText from '../../components/MentionText'

type View = 'dish' | 'people' | 'menu'

/** 活動的點餐：開放設定、菜單與價格、依品項和依人的統計（0084） */
export default function MealTab({ project, onProjectSaved }: { project: Project; onProjectSaved: () => Promise<void> }) {
  const { toast, confirm } = useUI()
  const [data, setData] = useState<Awaited<ReturnType<typeof loadMeals>> | null>(null)
  const [error, setError] = useState('')
  const [picked, setPicked] = useState<View | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [ordering, setOrdering] = useState<MealReg | null>(null)

  const load = useCallback(
    () =>
      loadMeals(project.id).then(
        (d) => {
          setData(d)
          setError('')
        },
        (e: Error) => setError(e.message),
      ),
    [project.id],
  )
  useEffect(() => {
    void load()
  }, [load])
  useRealtime('menu_items', load)
  useRealtime('meal_orders', load)
  useRealtime('registrations', load)

  const stats = useMemo(() => data && mealStats(data.items, data.orders, data.regs, Boolean(project.meal_offset), project.meal_min), [data, project.meal_offset, project.meal_min])

  if (error && !data) return <div className="empty-state">{error}</div>
  if (!data || !stats) return <div className="skeleton" style={{ height: 260 }} />

  const { items } = data
  const categories = [...new Set(items.map((i) => i.category).filter(Boolean))]
  // 報名表的單選題；選項改過文字時，大家選過的舊選項也列出來
  const questions = (project.reg_questions ?? [])
    .filter((q) => q.type === 'select')
    .map((q) => ({ ...q, options: [...new Set([...(q.options ?? []), ...data.regs.map((r) => r.answers?.[q.id] ?? '').filter(Boolean)])] }))
  const linked = questions.filter((q) => items.some((i) => i.plan_question === q.id))
  // 有人選、卻沒有對應餐點的方案；「不喝酒」這類選項不用對應
  const unlinked = linked.flatMap((q) =>
    q.options.filter((o) => !/^不/.test(o) && data.regs.some((r) => r.answers?.[q.id] === o) && !items.some((i) => i.plan_question === q.id && i.plan_options?.includes(o))),
  )
  const planReady = items.some((i) => i.plan_options !== undefined)
  const offsetReady = items.some((i) => i.offsettable !== undefined)
  // 還沒有人點餐時先看菜單
  const view = picked ?? (stats.billed.length ? 'dish' : 'menu')
  const offset = Boolean(project.meal_offset)

  const act = async (fn: () => Promise<void>, done?: string) => {
    try {
      await fn()
      if (done) toast(done)
      await load()
      return true
    } catch (e) {
      toast((e as Error).message, 'error')
      return false
    }
  }
  const copy = (text: string) =>
    navigator.clipboard.writeText(text).then(
      () => toast('已複製'),
      () => toast('瀏覽器不允許複製', 'error'),
    )
  /** 新餐點能不能折抵，跟同分類的其他餐點一樣 */
  const inherit = (d: MenuDraft): MenuDraft => {
    const same = items.filter((i) => i.category === d.category)
    return offsetReady && same.length > 0 && same.every((i) => !i.offsettable) ? { ...d, offsettable: false } : d
  }
  const remove = async (i: MenuItem) => {
    if (await confirm({ title: '刪除這個餐點？', body: `${itemLabel(i)} ${twd(i.price)}`, okLabel: '刪除', danger: true }))
      if (await act(() => deleteMenuItem(i.id), '已刪除餐點')) setEditing(null)
  }

  return (
    <div className="meals">
      <MealSettings key={`${project.meal_open}${project.meal_deadline}${project.meal_note}${offset}${project.meal_min}`} project={project} empty={!items.some((i) => i.available)} onSaved={onProjectSaved} />

      <div className="stats">
        <div className="stat">
          <small>已點餐</small>
          <strong>
            {stats.ordered.length}/{data.regs.length} 位
          </strong>
          <span className="muted">{stats.missing.length ? `還有 ${stats.missing.length} 位沒點` : data.regs.length ? '大家都點好了' : '還沒有報名成功的人'}</span>
        </div>
        <div className="stat">
          <small>餐費原價合計</small>
          <strong>{twd(stats.total)}</strong>
          <span className="muted">{stats.billed.length ? `平均每位 ${twd(Math.round(stats.total / stats.billed.length))}${linked.length ? '，含報名方案' : ''}` : '還沒有人點餐'}</span>
        </div>
        {offset && (
          <div className="stat">
            <small>實際要收</small>
            <strong>{twd(stats.due)}</strong>
            <span className="muted">原價扣掉報名費 {twd(stats.total - stats.due)}</span>
          </div>
        )}
      </div>

      <div className="meal-bar">
        <div className="seg">
          {(
            [
              ['dish', '依餐點'],
              ['people', '依人'],
              ['menu', `菜單（${items.length}）`],
            ] as const
          ).map(([id, label]) => (
            <button key={id} className={view === id ? 'on' : ''} aria-pressed={view === id} onClick={() => setPicked(id)}>
              {label}
            </button>
          ))}
        </div>
        {view === 'dish' && stats.billed.length > 0 && (
          <button className="ghost small" onClick={() => copy(kitchenText(project.name, items, stats))}>
            <Copy size={14} /> 複製點餐單
          </button>
        )}
        {view === 'people' && stats.billed.length > 0 && (
          <button className="ghost small" onClick={() => copy(peopleText(project.name, stats))}>
            <Copy size={14} /> 複製每人餐費
          </button>
        )}
        {view === 'menu' && editing !== 'new' && (
          <button className="small" onClick={() => setEditing('new')}>
            <Plus size={14} /> 新增餐點
          </button>
        )}
      </div>

      {unlinked.length > 0 && (
        <p className="warn-text small-text">
          有人報名時選了「{unlinked.join('」「')}」，但菜單沒有對應的餐點，所以沒有算進餐費。請在菜單編輯那個餐點，勾選要自動帶入的方案。
        </p>
      )}

      {view === 'dish' &&
        (stats.billed.length === 0 ? (
          <div className="empty-state">還沒有人點餐</div>
        ) : (
          <div className="panel">
            {menuSections(items.filter((i) => stats.counts.has(i.id))).map((s) => (
              <section key={s.category} className="meal-section">
                <h3>{s.category}</h3>
                <ul className="meal-lines">
                  {s.dishes.flatMap((d) =>
                    d.options.map((i) => (
                      <li key={i.id}>
                        <span>
                          {itemLabel(i)} <b>× {stats.counts.get(i.id)}</b>
                        </span>
                        <span>{twd(i.price * stats.counts.get(i.id)!)}</span>
                      </li>
                    )),
                  )}
                </ul>
              </section>
            ))}
          </div>
        ))}

      {view === 'people' && (
        <div className="panel">
          {data.regs.length === 0 && <div className="empty-state small">報名成功的人會出現在這裡</div>}
          <ul className="meal-people">
            {[...stats.ordered, ...stats.missing].map((p) => (
              <li key={p.reg.id}>
                <strong className="meal-who">{p.reg.name}</strong>
                {p.lines.length > 0 && <strong className="meal-due">實付 {twd(p.due)}</strong>}
                <button className="icon-btn" aria-label={`修改 ${p.reg.name} 的點餐`} disabled={!items.length} onClick={() => setOrdering(p.reg)}>
                  <Pencil size={15} />
                </button>
                <div className="meal-detail">
                  <small className="muted">
                    {p.lines.map((l, n) => (
                      <span key={l.item.id}>
                        {itemLabel(l.item)} × {l.qty}
                        {l.plan && '（報名方案）'}
                        {n < p.lines.length - 1 && '、'}
                      </span>
                    ))}
                    {!p.ordered && <span>{p.lines.length > 0 && '・'}還沒點餐</span>}
                  </small>
                  {p.credit > 0 && p.lines.length > 0 && (
                    <small className="muted">
                      <span>原價 {twd(p.total)}，</span>
                      <span>
                        折抵 {twd(p.used)}
                        {p.full > 0 && '，'}
                      </span>
                      {p.full > 0 && <span>暢飲方案 {twd(p.full)} 不折抵</span>}
                    </small>
                  )}
                  {p.short > 0 && <small className="warn-text">低消還差 {twd(p.short)}</small>}
                  {p.note && <small>備註：<MentionText inline text={p.note} onTagClick={null} /></small>}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {view === 'menu' && (
        <div className="panel">
          {editing === 'new' && (
            <ItemForm
              categories={categories}
              questions={planReady ? questions : []}
              onCancel={() => setEditing(null)}
              onSave={(d) => act(() => addMenuItem(project.id, inherit(d), Math.max(0, ...items.map((i) => i.sort)) + 1), `已新增 ${d.name}`)}
            />
          )}
          {items.length === 0 && editing !== 'new' && <div className="empty-state small">菜單還是空的，按「新增餐點」輸入名稱和價格</div>}
          {menuSections(items).map((s) => (
            <section key={s.category} className="meal-section">
              <h3>
                {s.category}
                {(offset || Boolean(project.meal_min)) && offsetReady && (
                  <label className="check small-text">
                    <input
                      type="checkbox"
                      aria-label={`${s.category}可折抵、計入低消`}
                      checked={s.dishes.every((d) => d.options.every((i) => i.offsettable))}
                      onChange={(e) =>
                        void act(
                          () => setOffsettable(s.dishes.flatMap((d) => d.options.map((i) => i.id)), e.target.checked),
                          e.target.checked ? `「${s.category}」改成可折抵、計入低消` : `「${s.category}」改成不折抵、不計入低消`,
                        )
                      }
                    />{' '}
                    {[offset && '報名費可折抵', project.meal_min && '計入低消'].filter(Boolean).join('、')}
                  </label>
                )}
              </h3>
              <ul className="meal-lines">
                {s.dishes.flatMap((d) =>
                  d.options.map((i) =>
                    editing === i.id ? (
                      <li key={i.id}>
                        <ItemForm
                          item={i}
                          categories={categories}
                          questions={planReady ? questions : []}
                          ordered={stats.counts.get(i.id)}
                          onCancel={() => setEditing(null)}
                          onDelete={() => void remove(i)}
                          onSave={async (d) => {
                            const ok = await act(() => saveMenuItem(i.id, d), '已更新餐點')
                            if (ok) setEditing(null)
                            return ok
                          }}
                        />
                      </li>
                    ) : (
                      <li key={i.id} className={i.available ? '' : 'off'}>
                        <span>
                          {itemLabel(i)} {i.note && <small className="tag">{i.note}</small>}{' '}
                          {i.plan_question && i.plan_options?.length ? (
                            <small className="tag accent">報名方案自動帶入</small>
                          ) : (
                            !i.available && <small className="tag warn">停止點餐</small>
                          )}
                        </span>
                        <span>
                          {twd(i.price)}
                          <button className="icon-btn" aria-label={`編輯 ${itemLabel(i)}`} onClick={() => setEditing(i.id)}>
                            <Pencil size={14} />
                          </button>
                        </span>
                      </li>
                    ),
                  ),
                )}
              </ul>
            </section>
          ))}
        </div>
      )}

      {ordering && (
        <MealDrawer
          token={ordering.ticket_token}
          paid={ordering.status === 'paid' ? ordering.amount : 0}
          title={`${ordering.name} 的點餐`}
          onClose={() => setOrdering(null)}
          onSaved={() => {
            setOrdering(null)
            void load()
          }}
        />
      )}
    </div>
  )
}

function MealSettings({ project, empty, onSaved }: { project: Project; empty: boolean; onSaved: () => Promise<void> }) {
  const { toast } = useUI()
  const [deadline, setDeadline] = useState(toLocalInput(project.meal_deadline ?? null))
  const [note, setNote] = useState(project.meal_note ?? '')
  const [min, setMin] = useState(project.meal_min ? String(project.meal_min) : '')
  // 還沒執行 0090 時沒有低消欄位
  const minReady = project.meal_min !== undefined
  const [busy, setBusy] = useState(false)
  const open = Boolean(project.meal_open)
  const late = Boolean(project.meal_deadline && new Date(project.meal_deadline) <= new Date())
  const dirty = deadline !== toLocalInput(project.meal_deadline ?? null) || note.trim() !== (project.meal_note ?? '') || (Number(min) || null) !== (project.meal_min ?? null)

  const save = async (patch: Partial<Project>, done: string) => {
    setBusy(true)
    const { error } = await supabase.from('projects').update(patch).eq('id', project.id)
    setBusy(false)
    if (error) return toast(error.message, 'error')
    toast(done)
    await onSaved()
  }

  return (
    <div className="panel meal-settings">
      <div className="settings-row">
        <div className="settings-text">
          <strong>開放點餐{open && late && <small className="warn-text">（已過截止時間）</small>}</strong>
          <small className="muted">
            {open
              ? '報名成功的人可以在「我的報名」點餐'
              : empty
                ? '先在下面的菜單新增餐點，再開放給報名者'
                : '開啟後，報名成功的人會在「我的報名」看到菜單'}
          </small>
        </div>
        <label className="switch">
          <input
            type="checkbox"
            aria-label="開放點餐"
            checked={open}
            disabled={busy || (!open && empty)}
            onChange={(e) => void save({ meal_open: e.target.checked }, e.target.checked ? '已開放點餐' : '已關閉點餐')}
          />
          <span />
        </label>
      </div>
      <div className="settings-row">
        <div className="settings-text">
          <strong>報名費可以折抵餐費</strong>
          <small className="muted">開啟後，餐點費用會扣掉已付的報名費；暢飲方案全額付。哪些分類可以折抵，在下面的菜單調整</small>
        </div>
        <label className="switch">
          <input
            type="checkbox"
            aria-label="報名費可以折抵餐費"
            checked={Boolean(project.meal_offset)}
            disabled={busy}
            onChange={(e) => void save({ meal_offset: e.target.checked }, '已更新折抵設定')}
          />
          <span />
        </label>
      </div>
      <form
        className="meal-form"
        onSubmit={(e) => {
          e.preventDefault()
          void save({ meal_deadline: deadline ? new Date(deadline).toISOString() : null, meal_note: note.trim() || null, ...(minReady ? { meal_min: Number(min) || null } : {}) }, '已儲存點餐設定')
        }}
      >
        <label className="seat-field">
          <small>點餐截止{project.meal_deadline ? `（${formatDateTime(project.meal_deadline)}）` : '（空白＝不限）'}</small>
          <input type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
        </label>
        {minReady && (
          <label className="seat-field">
            <small>每人低消（空白＝沒有）</small>
            <input type="number" inputMode="numeric" min={1} max={1000000} step={1} value={min} onChange={(e) => setMin(e.target.value)} />
          </label>
        )}
        <label className="seat-field grow">
          <small>給點餐者的說明</small>
          <input maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        <button className="ghost" disabled={busy || !dirty}>
          儲存
        </button>
      </form>
    </div>
  )
}

const blank: MenuDraft = { category: '', name: '', unit: '', price: 0, note: '', available: true }

function ItemForm({
  item,
  categories,
  questions,
  ordered,
  onSave,
  onCancel,
  onDelete,
}: {
  item?: StaffItem
  categories: string[]
  /** 報名表的單選題，可以設定選了哪個選項就自動帶入 */
  questions: (RegQuestion & { options: string[] })[]
  /** 已經被點的份數 */
  ordered?: number
  onSave: (d: MenuDraft) => Promise<boolean>
  onCancel: () => void
  onDelete?: () => void
}) {
  const [d, setD] = useState<MenuDraft>(item ? { category: item.category, name: item.name, unit: item.unit, price: item.price, note: item.note, available: item.available } : blank)
  const [planQ, setPlanQ] = useState(item?.plan_question ?? '')
  const [planO, setPlanO] = useState(item?.plan_options ?? [])
  // 已經設定的對應一定列出來，儲存時才不會漏掉還沒確認收款的人選的舊選項
  const planOptions = [
    ...new Set([...(questions.find((q) => q.id === planQ)?.options ?? []), ...(planQ && planQ === item?.plan_question ? (item.plan_options ?? []) : [])]),
  ]
  const [price, setPrice] = useState(item ? String(item.price) : '')
  const [busy, setBusy] = useState(false)
  const set = (patch: Partial<MenuDraft>) => setD((o) => ({ ...o, ...patch }))

  const planLink = () => {
    const on = planOptions.filter((o) => planO.includes(o))
    return { plan_question: on.length ? planQ : null, plan_options: on }
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    const ok = await onSave({ ...d, category: d.category.trim(), name: d.name.trim(), unit: d.unit.trim(), note: d.note.trim(), price: Number(price), ...(questions.length ? planLink() : {}) })
    setBusy(false)
    // 連續新增：保留分類，方便一次輸入好幾道
    if (ok && !item) {
      setD({ ...blank, category: d.category })
      setPlanO([])
      setPrice('')
    }
  }
  return (
    <form className="meal-form meal-item-form" onSubmit={submit}>
      <label className="seat-field grow">
        <small>名稱</small>
        <input required autoFocus={!item} maxLength={40} pattern=".*\S.*" value={d.name} onChange={(e) => set({ name: e.target.value })} />
      </label>
      <label className="seat-field">
        <small>價格</small>
        <input required type="number" inputMode="numeric" min={0} max={1000000} step={1} value={price} onChange={(e) => setPrice(e.target.value)} />
      </label>
      <label className="seat-field">
        <small>份量</small>
        <input maxLength={20} placeholder="例如 1 串" value={d.unit} onChange={(e) => set({ unit: e.target.value })} />
      </label>
      <label className="seat-field">
        <small>分類</small>
        <input maxLength={20} list="meal-categories" value={d.category} onChange={(e) => set({ category: e.target.value })} />
        <datalist id="meal-categories">
          {categories.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </label>
      <label className="seat-field">
        <small>標示</small>
        <input maxLength={40} placeholder="例如 可素" value={d.note} onChange={(e) => set({ note: e.target.value })} />
      </label>
      {questions.length > 0 && (
        <div className="meal-plan">
          <label className="seat-field">
            <small>依報名方案自動帶入</small>
            <select value={planQ} onChange={(e) => setPlanQ(e.target.value)}>
              <option value="">不自動帶入</option>
              {questions.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.label}
                </option>
              ))}
            </select>
          </label>
          {planOptions.map((o) => (
            <label key={o} className="check">
              <input type="checkbox" checked={planO.includes(o)} onChange={(e) => setPlanO((l) => (e.target.checked ? [...l, o] : l.filter((x) => x !== o)))} /> {o}
            </label>
          ))}
        </div>
      )}
      <label className="check">
        <input type="checkbox" checked={d.available} onChange={(e) => set({ available: e.target.checked })} /> 可以點
      </label>
      <div className="row-left">
        <button className="small" disabled={busy}>
          {item ? '儲存' : '新增'}
        </button>
        <button type="button" className="ghost small" onClick={onCancel}>
          {item ? '取消' : '完成'}
        </button>
        {onDelete && !ordered && (
          <button type="button" className="ghost small danger" onClick={onDelete}>
            <Trash2 size={14} /> 刪除
          </button>
        )}
      </div>
      {Boolean(ordered) && <small className="warn-text">已經有人點了 {ordered} 份，改價格會一起改到他們的餐費；不想再賣就取消「可以點」</small>}
    </form>
  )
}
