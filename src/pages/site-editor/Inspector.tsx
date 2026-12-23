import type { ReactNode } from 'react'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { useDragSort, moveItem } from '../../lib/dragSort'
import { isBuiltin, newId, siteHref, type Block, type BlockItem } from '../../lib/site'
import { youtubeEmbed } from '../../lib/works'
import CoverPicker from '../../components/CoverPicker'
import SortHandle from '../../components/SortHandle'
import { blockInfo } from './blockInfo'

type Patch = (p: Partial<Block>, field?: string) => void

function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="se-field">
      <span className="prop-label">{label}</span>
      {children}
      {hint && <small className="muted">{hint}</small>}
    </div>
  )
}

function Seg<V extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: V
  options: [V, string][]
  onChange: (v: V) => void
  label: string
}) {
  return (
    <div className="seg wide" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" className={v === value ? 'on' : ''} aria-pressed={v === value} onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </div>
  )
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="se-toggle">
      {label}
      <span className="switch">
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span />
      </span>
    </label>
  )
}

function LinkField({ value, onChange }: { value: string | undefined; onChange: (v: string) => void }) {
  const bad = Boolean(value?.trim()) && !siteHref(value)
  return (
    <Field
      label="連結"
      hint={bad ? <span className="error">看不懂這個連結，訪客不會看到</span> : '貼上網址，或站內頁面，例如 /my、/site/works'}
    >
      <input value={value ?? ''} placeholder="https://…" aria-label="連結" onChange={(e) => onChange(e.target.value)} />
    </Field>
  )
}

const itemNames: Partial<Record<Block['type'], string>> = { cards: '卡片', gallery: '照片', faq: '問題' }
const MAX_ITEMS = 24

/** 卡片、照片、問題的清單：可以拖曳排序 */
function Items({ block, patch }: { block: Block; patch: Patch }) {
  const items = block.items ?? []
  const name = itemNames[block.type]!
  const set = (id: string, p: Partial<BlockItem>, field: string) =>
    patch({ items: items.map((x) => (x.id === id ? { ...x, ...p } : x)) }, `${id}.${field}`)
  const sort = useDragSort(items.length, (from, to) => patch({ items: moveItem(items, from, to) }))
  return (
    <Field label={`${name}（${items.length}）`}>
      <div className="se-items" ref={sort.listRef}>
        {items.map((x, i) => (
          <div key={x.id} data-sort-item className={`se-item ${sort.itemClass(i)}`}>
            <div className="se-item-head">
              <SortHandle size={14} {...sort.handleProps(i)} />
              <input
                value={x.title ?? ''}
                placeholder={block.type === 'gallery' ? '照片說明（可留空）' : `${name}標題`}
                aria-label={`${name} ${i + 1} 標題`}
                onChange={(e) => set(x.id, { title: e.target.value }, 'title')}
              />
              <button
                type="button"
                className="icon-btn"
                aria-label={`刪除${name} ${i + 1}`}
                title="刪除"
                onClick={() => patch({ items: items.filter((y) => y.id !== x.id) })}
              >
                <Trash2 size={14} />
              </button>
            </div>
            {block.type !== 'faq' && (x.image || block.type === 'cards') && (
              <CoverPicker
                value={x.image ?? null}
                folder="site"
                label="上傳圖片"
                aspect={x.image ? '16 / 9' : '16 / 4'}
                onChange={(image) => set(x.id, { image }, 'image')}
              />
            )}
            {block.type === 'cards' && (
              <input
                value={x.href ?? ''}
                placeholder="點卡片要去的連結（可留空）"
                aria-label={`${name} ${i + 1} 連結`}
                onChange={(e) => set(x.id, { href: e.target.value }, 'href')}
              />
            )}
          </div>
        ))}
      </div>
      {items.length < MAX_ITEMS &&
        (block.type === 'gallery' ? (
          <CoverPicker
            key={items.length}
            value={null}
            folder="site"
            label="加入照片"
            aspect="16 / 5"
            onChange={(image) => image && patch({ items: [...items, { id: newId(), image }] })}
          />
        ) : (
          <button type="button" className="ghost small" onClick={() => patch({ items: [...items, { id: newId(), title: '', body: '' }] })}>
            <Plus size={14} /> 加一個{name}
          </button>
        ))}
    </Field>
  )
}

const limits: Partial<Record<Block['type'], number>> = { upcoming: 0, videos: 6, polls: 0, surveys: 0, works: 6, posts: 0, past: 0, updates: 3 }

/** 右側面板：選取區塊的設定 */
export default function Inspector({ block: b, patch, onMove }: { block: Block; patch: Patch; onMove: (d: -1 | 1) => void }) {
  const info = blockInfo[b.type]
  const has = (...t: Block['type'][]) => t.includes(b.type)
  const limit = limits[b.type]
  return (
    <div className="se-inspector">
      <div className="se-inspector-head">
        <info.icon size={18} />
        <div>
          <strong>{info.label}</strong>
          <small className="muted">{info.hint}</small>
        </div>
        <button type="button" className="icon-btn" title="往上移" aria-label="往上移" onClick={() => onMove(-1)}>
          <ArrowUp size={16} />
        </button>
        <button type="button" className="icon-btn" title="往下移" aria-label="往下移" onClick={() => onMove(1)}>
          <ArrowDown size={16} />
        </button>
      </div>

      <Toggle label="在官網顯示" checked={!b.hidden} onChange={(v) => patch({ hidden: v ? undefined : true })} />

      {b.type === 'hero' && (
        <>
          <Toggle label="顯示圖示" checked={b.logo !== false} onChange={(v) => patch({ logo: v })} />
          <Toggle label="顯示 Discord 人數" checked={b.counts !== false} onChange={(v) => patch({ counts: v })} />
          <Toggle label="顯示預設按鈕" checked={b.buttons !== false} onChange={(v) => patch({ buttons: v })} />
          <Field label="背景圖片">
            <CoverPicker value={b.image ?? null} folder="site" label="上傳背景" onChange={(image) => patch({ image })} />
          </Field>
          <Field label="自訂按鈕">
            <input
              value={b.label ?? ''}
              placeholder="按鈕文字（可留空）"
              aria-label="按鈕文字"
              maxLength={30}
              onChange={(e) => patch({ label: e.target.value }, 'label')}
            />
          </Field>
          <LinkField value={b.href} onChange={(href) => patch({ href }, 'href')} />
        </>
      )}

      {has('image', 'split') && (
        <>
          <Field label="圖片">
            <CoverPicker value={b.image ?? null} folder="site" label="上傳圖片" onChange={(image) => patch({ image })} />
          </Field>
          <Field label="替代文字" hint="給看不到圖片的人與搜尋引擎">
            <input value={b.alt ?? ''} aria-label="替代文字" onChange={(e) => patch({ alt: e.target.value }, 'alt')} />
          </Field>
        </>
      )}
      {b.type === 'split' && (
        <Field label="圖片位置">
          <Seg
            label="圖片位置"
            value={b.side ?? 'left'}
            options={[
              ['left', '左邊'],
              ['right', '右邊'],
            ]}
            onChange={(side) => patch({ side })}
          />
        </Field>
      )}
      {has('image', 'divider') && (
        <Field label="大小">
          <Seg
            label="大小"
            value={b.size ?? (b.type === 'image' ? 'l' : 'm')}
            options={[
              ['s', '小'],
              ['m', '中'],
              ['l', '大'],
            ]}
            onChange={(size) => patch({ size })}
          />
        </Field>
      )}
      {has('image', 'split', 'cta') && <LinkField value={b.href} onChange={(href) => patch({ href }, 'href')} />}
      {b.type === 'video' && (
        <Field
          label="YouTube 網址"
          hint={b.href && !youtubeEmbed(b.href) ? <span className="error">看起來不是 YouTube 影片網址</span> : undefined}
        >
          <input
            value={b.href ?? ''}
            placeholder="https://youtu.be/…"
            aria-label="YouTube 網址"
            onChange={(e) => patch({ href: e.target.value }, 'href')}
          />
        </Field>
      )}
      {itemNames[b.type] && <Items key={b.id} block={b} patch={patch} />}

      {limit !== undefined && (
        <Field label="最多顯示">
          <select
            aria-label="最多顯示"
            value={b.limit ?? limit}
            onChange={(e) => patch({ limit: Number(e.target.value) || undefined })}
          >
            {limit === 0 && <option value={0}>全部</option>}
            {[1, 2, 3, 4, 6, 9, 12].map((n) => (
              <option key={n} value={n}>
                {n} 筆
              </option>
            ))}
          </select>
        </Field>
      )}

      {!has('hero', 'divider') && (
        <>
          <Field label="底色">
            <Seg
              label="底色"
              value={b.bg ?? 'none'}
              options={[
                ['none', '無'],
                ['panel', '深灰'],
                ['accent', '紫色'],
              ]}
              onChange={(v) => patch({ bg: v === 'none' ? undefined : v })}
            />
          </Field>
          <Field label="對齊">
            <Seg
              label="對齊"
              value={b.align ?? 'left'}
              options={[
                ['left', '靠左'],
                ['center', '置中'],
              ]}
              onChange={(v) => patch({ align: v === 'left' ? undefined : v })}
            />
          </Field>
        </>
      )}
      {isBuiltin(b.type) && b.type !== 'hero' && (
        <small className="muted">這是內建區塊，內容會自動更新。不需要時可以隱藏，標題清空會恢復原本的文字。</small>
      )}
    </div>
  )
}
