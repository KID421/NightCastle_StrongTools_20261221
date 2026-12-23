import { useCallback, useEffect, useState } from 'react'
import { Check, ExternalLink, Pencil, Plus, Trash2 } from 'lucide-react'
import ResourceDialog from '../components/ResourceDialog'
import ResourceIcon from '../components/ResourceIcon'
import SortHandle from '../components/SortHandle'
import { moveItem, useDragSort } from '../lib/dragSort'
import type { ResourceLink } from '../lib/resources'
import { supabase } from '../lib/supabase'
import { useUI } from '../lib/ui'

/** 資料區：管理員自訂的雲端與資料連結 */
export default function Resources() {
  const { toast, confirm } = useUI()
  const [items, setItems] = useState<ResourceLink[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [dialog, setDialog] = useState<ResourceLink | 'new' | null>(null)

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('resource_links')
      .select('id, name, url, icon, sort')
      .order('sort')
      .order('created_at')
    setError(error?.message ?? null)
    if (!error) setItems((data as ResourceLink[]) ?? [])
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const list = items ?? []
  const sort = useDragSort<HTMLUListElement>(list.length, async (from, to) => {
    const next = moveItem(list, from, to)
    setItems(next)
    const results = await Promise.all(
      next.map((x, i) => (x.sort === i ? null : supabase.from('resource_links').update({ sort: i }).eq('id', x.id))),
    )
    const failed = results.find((r) => r?.error)
    if (failed?.error) toast(failed.error.message, 'error')
    await load()
  })

  const remove = async (x: ResourceLink) => {
    const ok = await confirm({
      title: `刪除「${x.name}」？`,
      body: '只會移除這裡的連結，雲端裡的檔案不受影響。',
      danger: true,
      okLabel: '刪除',
    })
    if (!ok) return
    const { error } = await supabase.from('resource_links').delete().eq('id', x.id)
    if (error) return toast(error.message, 'error')
    toast(`已刪除「${x.name}」`)
    await load()
  }

  return (
    <section>
      <div className="page-head">
        <div>
          <h1>資料區</h1>
          <p className="muted page-sub">夜城的雲端與常用資料，點圖示就會打開。只有管理員看得到。</p>
        </div>
        <div className="row-left">
          {list.length > 0 && (
            <button className="ghost" aria-pressed={editing} onClick={() => setEditing((v) => !v)}>
              {editing ? <Check size={15} /> : <Pencil size={15} />} {editing ? '完成' : '編輯'}
            </button>
          )}
          <button disabled={!items} onClick={() => setDialog('new')}>
            <Plus size={15} /> 新增
          </button>
        </div>
      </div>

      {error && <p className="error">讀取資料區失敗：{error}（請先執行 0050 的 SQL）</p>}
      {!items && !error && <div className="skeleton" style={{ height: 160 }} />}
      {items?.length === 0 && <div className="empty-state">還沒有資料，按「新增」放上雲端資料夾或常用連結</div>}

      {editing && list.length > 0 ? (
        <ul className="res-list" ref={sort.listRef}>
          {list.map((x, i) => (
            <li key={x.id} data-sort-item className={sort.itemClass(i)}>
              <SortHandle {...sort.handleProps(i)} />
              <ResourceIcon icon={x.icon} url={x.url} size={38} />
              <span className="res-row-text">
                <strong>{x.name}</strong>
                <small className="muted">{x.url}</small>
              </span>
              <button className="icon-btn" title="編輯" aria-label={`編輯 ${x.name}`} onClick={() => setDialog(x)}>
                <Pencil size={16} />
              </button>
              <button className="icon-btn" title="刪除" aria-label={`刪除 ${x.name}`} onClick={() => void remove(x)}>
                <Trash2 size={16} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="res-grid">
          {list.map((x) => (
            <a key={x.id} className="res-card" href={x.url} target="_blank" rel="noopener noreferrer" title={x.name}>
              <ResourceIcon icon={x.icon} url={x.url} size={64} />
              <span className="res-name">{x.name}</span>
              <ExternalLink size={13} className="res-ext" aria-label="另開分頁" />
            </a>
          ))}
        </div>
      )}

      {list.length > 0 && (
        <p className="muted small-text">
          這裡只控制誰看得到連結。誰能打開雲端資料夾，由該雲端自己的「共用」設定決定。
        </p>
      )}
      {dialog && (
        <ResourceDialog
          item={dialog === 'new' ? null : dialog}
          nextSort={Math.max(-1, ...list.map((x) => x.sort)) + 1}
          onSaved={() => void load()}
          onClose={() => setDialog(null)}
        />
      )}
    </section>
  )
}
