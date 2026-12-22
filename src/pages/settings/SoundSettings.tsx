import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AudioLines, Play, Plus, Trash2, Upload } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useUI } from '../../lib/ui'
import { moveItem, useDragSort } from '../../lib/dragSort'
import {
  playSound,
  removeSoundFile,
  SOUND_ACCEPT,
  SOUND_HINT,
  uploadSound,
  useAudioUnlock,
  useStreetSounds,
  type StreetSound,
} from '../../lib/sounds'
import EmojiInput from '../../components/EmojiInput'
import SortHandle from '../../components/SortHandle'

const NAME_MAX = 20
const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** 夜城街道的語音：新增、改名、音量、排序、停用、換檔、刪除 */
export default function SoundSettings() {
  const { toast, confirm } = useUI()
  const { sounds, error, reload } = useStreetSounds()
  const [busy, setBusy] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const block = useRef<HTMLDivElement>(null)
  const [params] = useSearchParams()
  useAudioUnlock()

  const wanted = params.get('section') === 'sounds' && sounds !== null
  useEffect(() => {
    if (wanted) block.current?.scrollIntoView({ block: 'start' })
  }, [wanted])

  const list = sounds ?? []
  const sort = useDragSort(list.length, async (from, to) => {
    const next = moveItem(list, from, to)
    const results = await Promise.all(
      next.map((s, i) => (s.sort === i ? null : supabase.from('street_sounds').update({ sort: i }).eq('id', s.id))),
    )
    const failed = results.find((r) => r?.error)
    if (failed?.error) toast(failed.error.message, 'error')
    await reload()
  })

  const update = async (s: StreetSound, patch: Partial<StreetSound>) => {
    const { error } = await supabase.from('street_sounds').update(patch).eq('id', s.id)
    if (error) toast(error.message, 'error')
    await reload()
    return !error
  }

  const add = async (files: File[]) => {
    setBusy(true)
    let position = Math.max(-1, ...list.map((s) => s.sort))
    let added = 0
    for (const file of files) {
      try {
        const path = await uploadSound(file)
        const name = [...(file.name.replace(/\.[^.]+$/, '').trim() || '新語音')].slice(0, NAME_MAX).join('')
        const { error } = await supabase.from('street_sounds').insert({ name, path, sort: ++position })
        if (error) {
          await removeSoundFile(path)
          throw error
        }
        added++
      } catch (e) {
        toast(`${file.name}：${message(e)}`, 'error')
      }
    }
    setBusy(false)
    if (added) toast(`已新增 ${added} 個語音`)
    await reload()
  }

  const replace = async (s: StreetSound, file: File) => {
    setBusy(true)
    try {
      const path = await uploadSound(file)
      if (await update(s, { path })) {
        await removeSoundFile(s.path)
        toast('已更換語音檔')
      } else await removeSoundFile(path)
    } catch (e) {
      toast(message(e), 'error')
    }
    setBusy(false)
  }

  const remove = async (s: StreetSound) => {
    const ok = await confirm({
      title: `刪除「${s.name}」？`,
      body: '語音檔會一起刪除，無法復原。只是暫時不用的話，可以改成停用。',
      danger: true,
      okLabel: '刪除',
    })
    if (!ok) return
    const { error } = await supabase.from('street_sounds').delete().eq('id', s.id)
    if (error) return toast(error.message, 'error')
    await removeSoundFile(s.path)
    toast('已刪除語音')
    await reload()
  }

  return (
    <div className="panel settings-block" ref={block}>
      <div className="settings-row">
        <span className="settings-icon">
          <AudioLines size={18} />
        </span>
        <div className="settings-text">
          <strong>夜城街道語音</strong>
          <small className="muted">玩家按下按鈕，街上的人都會聽到。修改後立即生效。支援 {SOUND_HINT}。</small>
        </div>
        <button className="small" disabled={busy || !!error || !sounds} onClick={() => picker.current?.click()}>
          <Plus size={14} /> {busy ? '上傳中…' : '新增語音'}
        </button>
        <input
          ref={picker}
          type="file"
          accept={SOUND_ACCEPT}
          multiple
          hidden
          onChange={(e) => {
            const files = [...(e.target.files ?? [])]
            e.target.value = ''
            if (files.length) void add(files)
          }}
        />
      </div>
      {error && <p className="error small-text">讀取語音失敗：{error}（請先執行 0031 的 SQL）</p>}
      {!error && sounds?.length === 0 && <div className="empty-state small">還沒有語音，按「新增語音」上傳</div>}
      <div ref={sort.listRef} className="sound-list">
        {list.map((s, i) => (
          <div key={s.id} data-sort-item className={`sound-row ${s.active ? '' : 'off'} ${sort.itemClass(i)}`}>
            <SortHandle {...sort.handleProps(i)} />
            <button
              className="icon-btn"
              aria-label={`試聽 ${s.name}`}
              title="試聽"
              onClick={() => void playSound(s, 'preview').catch((e) => toast(`無法播放：${message(e)}`, 'error'))}
            >
              <Play size={16} />
            </button>
            <SoundName sound={s} onSave={(name) => void update(s, { name })} />
            <SoundVolume sound={s} onSave={(volume) => void update(s, { volume })} />
            <label className="switch" title={s.active ? '使用中' : '已停用'}>
              <input
                type="checkbox"
                aria-label={`啟用 ${s.name}`}
                checked={s.active}
                onChange={(e) => void update(s, { active: e.target.checked })}
              />
              <span />
            </label>
            <label className="icon-btn sound-replace" title="更換語音檔">
              <Upload size={16} />
              <input
                type="file"
                accept={SOUND_ACCEPT}
                aria-label={`更換 ${s.name} 的語音檔`}
                disabled={busy}
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (file) void replace(s, file)
                }}
              />
            </label>
            <button className="icon-btn" title="刪除" aria-label={`刪除 ${s.name}`} onClick={() => void remove(s)}>
              <Trash2 size={16} />
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}

function SoundName({ sound, onSave }: { sound: StreetSound; onSave: (name: string) => void }) {
  const [name, setName] = useState(sound.name)
  useEffect(() => setName(sound.name), [sound.name])
  return (
    <EmojiInput
      wrapClass="sound-name"
      value={name}
      onValue={(v) => setName([...v].slice(0, NAME_MAX).join(''))}
      aria-label="語音名稱"
      onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && e.currentTarget.blur()}
      onBlur={() => {
        const next = name.trim()
        if (!next) setName(sound.name)
        else if (next !== sound.name) onSave(next)
      }}
    />
  )
}

function SoundVolume({ sound, onSave }: { sound: StreetSound; onSave: (volume: number) => void }) {
  const [volume, setVolume] = useState(sound.volume)
  useEffect(() => setVolume(sound.volume), [sound.volume])
  const save = () => volume !== sound.volume && onSave(volume)
  return (
    <input
      type="range"
      min={0.05}
      max={1}
      step={0.05}
      value={volume}
      title={`音量 ${Math.round(volume * 100)}%`}
      aria-label={`${sound.name} 音量`}
      onChange={(e) => setVolume(Number(e.target.value))}
      onPointerUp={save}
      onKeyUp={save}
      onBlur={save}
    />
  )
}
