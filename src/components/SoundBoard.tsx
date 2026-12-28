import { useEffect } from 'react'
import { loadSound, type StreetSound } from '../lib/sounds'
import { freeKeys } from '../lib/streetKeys'

/** 前幾個語音的鍵盤快捷鍵 */
const soundKeys = ['Z', 'X', 'C', 'V', 'B', 'N', 'M']

/** 夜城街道的語音按鈕：按一下，街上的人都聽得到。hidden＝只留鍵盤快捷鍵 */
export default function SoundBoard({
  sounds,
  hidden = false,
  onPlay,
}: {
  sounds: StreetSound[] | null
  hidden?: boolean
  onPlay: (s: StreetSound) => void
}) {
  // 先下載好，按下去才不會慢半拍
  useEffect(() => {
    sounds?.forEach((s) => void loadSound(s.path).catch(() => {}))
  }, [sounds])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || !freeKeys(e)) return
      const s = sounds?.[soundKeys.findIndex((k) => e.code === `Key${k}`)]
      if (s) onPlay(s)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [sounds, onPlay])

  if (hidden || !sounds?.length) return null
  return (
    <div className="desk-sounds">
      {sounds.map((s, i) => (
        <button
          key={s.id}
          className="hud-btn"
          // 按下就播，不等放開；同時按著走路鍵也有反應。鍵盤 Enter 走 onClick
          onPointerDown={(e) => e.button === 0 && onPlay(s)}
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => e.detail === 0 && onPlay(s)}
        >
          {s.name}
          {soundKeys[i] && <kbd>{soundKeys[i]}</kbd>}
        </button>
      ))}
    </div>
  )
}
