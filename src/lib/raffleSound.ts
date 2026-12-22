/** 抽獎音效：直接合成，不用下載檔案 */
let ctx: AudioContext | undefined
let lastTick = 0

function audio() {
  ctx ??= new AudioContext()
  if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
  return ctx
}

function tone(freq: number, at: number, length: number, volume: number, type: OscillatorType) {
  const c = audio()
  if (c.state !== 'running') return
  const osc = c.createOscillator()
  const gain = c.createGain()
  osc.type = type
  osc.frequency.value = freq
  const t = c.currentTime + at
  gain.gain.setValueAtTime(0.0001, t)
  gain.gain.exponentialRampToValueAtTime(volume, t + 0.01)
  gain.gain.exponentialRampToValueAtTime(0.0001, t + length)
  osc.connect(gain).connect(c.destination)
  osc.start(t)
  osc.stop(t + length + 0.02)
}

/** 先點過畫面一次，瀏覽器才准出聲 */
export const unlockSound = () => void audio()

/** 熄燈聲：剩越少人音越高 */
export function tick(progress: number) {
  const now = performance.now()
  if (now - lastTick < 45) return
  lastTick = now
  tone(320 + progress * 520, 0, 0.07, 0.12, 'triangle')
}

export function fanfare() {
  ;[523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, i * 0.11, i === 3 ? 1.4 : 0.35, 0.2, 'triangle'))
  ;[261.63, 392, 523.25].forEach((f) => tone(f, 0.33, 1.6, 0.09, 'sine'))
}
