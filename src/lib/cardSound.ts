/** 夜城名片的音效：直接合成，不用下載檔案 */
const KEY = 'nc_card_quiet'
export const isCardQuiet = () => localStorage.getItem(KEY) === '1'
export const setCardQuiet = (on: boolean) => localStorage.setItem(KEY, on ? '1' : '0')

let ctx: AudioContext | undefined
let noise: AudioBuffer | undefined

/** 瀏覽器要先點過畫面才准出聲；還不能出聲就跳過，不要等到之後才突然響 */
async function ready() {
  if (isCardQuiet()) return null
  ctx ??= new AudioContext()
  if (ctx.state !== 'running')
    await Promise.race([ctx.resume().catch(() => {}), new Promise((done) => setTimeout(done, 200))])
  return ctx.state === 'running' ? ctx : null
}

/** 音量包絡：很快響起、慢慢消失 */
function envelope(c: AudioContext, at: number, long: number, volume: number) {
  const g = c.createGain()
  g.gain.setValueAtTime(0.0001, at)
  g.gain.exponentialRampToValueAtTime(volume, at + 0.008)
  g.gain.exponentialRampToValueAtTime(0.0001, at + long)
  g.connect(c.destination)
  return g
}

function tone(c: AudioContext, at: number, from: number, to: number, long: number, volume: number, type: OscillatorType) {
  const o = c.createOscillator()
  o.type = type
  o.frequency.setValueAtTime(from, at)
  o.frequency.exponentialRampToValueAtTime(to, at + long)
  o.connect(envelope(c, at, long, volume))
  o.start(at)
  o.stop(at + long + 0.02)
}

/** 一小段雜訊：霓虹燈的電流聲、資料讀取聲 */
function hiss(c: AudioContext, at: number, long: number, volume: number, freq: number) {
  if (!noise) {
    noise = c.createBuffer(1, c.sampleRate / 2, c.sampleRate)
    const data = noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  }
  const s = c.createBufferSource()
  s.buffer = noise
  const f = c.createBiquadFilter()
  f.type = 'bandpass'
  f.frequency.value = freq
  f.Q.value = 3
  s.connect(f).connect(envelope(c, at, long, volume))
  s.start(at)
  s.stop(at + long + 0.02)
}

/** 打開名片：霓虹燈閃兩下、通電、亮起 */
export async function bootSound() {
  const c = await ready()
  if (!c) return
  const t = c.currentTime
  hiss(c, t, 0.06, 0.25, 2400)
  hiss(c, t + 0.16, 0.09, 0.3, 1800)
  tone(c, t + 0.28, 55, 220, 0.5, 0.1, 'sawtooth')
  ;[220, 329.63, 493.88, 659.25].forEach((f, i) => tone(c, t + 0.42 + i * 0.06, f, f, 0.8, 0.055, 'triangle'))
}

/** 切換 QR Code：每個平台音高不同，接著是資料讀取聲和完成音 */
export async function switchSound(index: number) {
  const c = await ready()
  if (!c) return
  const t = c.currentTime
  const base = 330 * 2 ** ([0, 3, 5, 7, 10, 12, 15][index % 7] / 12)
  tone(c, t, base * 2, base, 0.09, 0.1, 'square')
  for (let i = 0; i < 6; i++) hiss(c, t + 0.08 + i * 0.055, 0.03, 0.14, 2200 + ((i * 7) % 5) * 500)
  tone(c, t + 0.44, base * 2, base * 2, 0.35, 0.09, 'triangle')
}
