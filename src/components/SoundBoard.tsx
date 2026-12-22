import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Settings2, Volume2, VolumeX } from 'lucide-react'
import { getVolume, loadSound, setVolume, useAudioUnlock, type StreetSound } from '../lib/sounds'

/** 前幾個語音的鍵盤快捷鍵 */
const soundKeys = ['Z', 'X', 'C', 'V', 'B', 'N', 'M']

/** 夜城街道的語音按鈕：按一下，街上的人都聽得到 */
export default function SoundBoard({
  sounds,
  error,
  admin,
  onPlay,
}: {
  sounds: StreetSound[] | null
  error: string | null
  admin: boolean
  onPlay: (s: StreetSound) => void
}) {
  const ready = useAudioUnlock()
  const [volume, setVol] = useState(getVolume)
  const [before, setBefore] = useState(0.8)

  // 先下載好，按下去才不會慢半拍
  useEffect(() => {
    sounds?.forEach((s) => void loadSound(s.path).catch(() => {}))
  }, [sounds])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
      if ((e.target as HTMLElement).closest?.('input:not([type="range"]), textarea, select, [contenteditable="true"]'))
        return
      if (document.querySelector('.modal-backdrop')) return
      const s = sounds?.[soundKeys.findIndex((k) => e.code === `Key${k}`)]
      if (s) onPlay(s)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [sounds, onPlay])

  const change = (v: number) => {
    setVol(v)
    setVolume(v)
  }
  const mute = () => {
    if (volume > 0) setBefore(volume)
    change(volume > 0 ? 0 : before)
  }

  return (
    <div className="soundboard">
      <div className="soundboard-head">
        <strong>語音</strong>
        <small className="muted">按一下，街上的人都聽得到；連續按會累積連擊</small>
        <span style={{ flex: 1 }} />
        {!ready && <span className="chip due today">點一下畫面開啟聲音</span>}
        <button className="icon-btn" aria-label={volume ? '靜音' : '取消靜音'} onClick={mute}>
          {volume ? <Volume2 size={17} /> : <VolumeX size={17} />}
        </button>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={volume}
          aria-label="語音音量"
          onChange={(e) => change(Number(e.target.value))}
          onPointerUp={(e) => e.currentTarget.blur()}
        />
        {admin && (
          <Link to="/settings?section=sounds" className="icon-btn" title="管理語音" aria-label="管理語音">
            <Settings2 size={17} />
          </Link>
        )}
      </div>
      {error && admin && <p className="muted small-text">語音還沒開啟，請先執行 0031 的 SQL（{error}）</p>}
      {!error && sounds?.length === 0 && <p className="muted small-text">還沒有語音</p>}
      <div className="soundboard-list">
        {sounds?.map((s, i) => (
          <button
            key={s.id}
            className="ghost"
            // 按下就播，不等放開；同時按著走路鍵也有反應。鍵盤 Enter 走 onClick
            onPointerDown={(e) => e.button === 0 && onPlay(s)}
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => e.detail === 0 && onPlay(s)}
          >
            {s.name}
            {soundKeys[i] && <kbd className="fine-only">{soundKeys[i]}</kbd>}
          </button>
        ))}
      </div>
    </div>
  )
}
