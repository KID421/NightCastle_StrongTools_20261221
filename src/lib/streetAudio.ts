/** 夜城街道的背景音樂與音效：全部由程式合成，沒有音檔，也沒有授權問題 */
import { floorAt, RIVER } from './streetWorld'
import { inNeon, QUAY } from './streetNeon'
import { skyAt } from './streetClock'
import { mixer, silence } from './sounds'

export type Sfx = 'stone' | 'wood' | 'metal' | 'jump' | 'land' | 'star' | 'eat' | 'chat' | 'open' | 'emote' | 'bell' | 'leaf' | 'meow' | 'arcade' | 'gong' | 'penguin' | 'baa' | 'firework'

// ---------- 音量 ----------
export type Track = 'music' | 'sfx'
const keys: Record<Track, string> = { music: 'nc_street_music', sfx: 'nc_street_sfx' }
const usual: Record<Track, number> = { music: 0.5, sfx: 0.7 }
export function getLevel(t: Track) {
  const raw = localStorage.getItem(keys[t])
  const v = raw === null ? usual[t] : Number(raw)
  return v >= 0 && v <= 1 ? v : usual[t]
}
const listeners = new Set<() => void>()
export function setLevel(t: Track, v: number) {
  localStorage.setItem(keys[t], String(v))
  listeners.forEach((f) => f())
}

const MUTE_KEY = 'nc_street_quiet'
export const isQuiet = () => localStorage.getItem(MUTE_KEY) === '1'
export function setQuiet(on: boolean) {
  localStorage.setItem(MUTE_KEY, on ? '1' : '0')
  silence(on)
}

// ---------- 曲子 ----------
const BPM = 104
const BEAT = 60 / BPM
/** 和弦：低音與三個音（MIDI 音高），每個小節一個。小調的合成器夜曲 */
const chords = [
  [45, 57, 60, 64], [41, 57, 60, 65], [48, 55, 60, 64], [43, 55, 59, 62],
  [45, 57, 60, 64], [41, 57, 60, 65], [50, 57, 62, 65], [40, 56, 59, 64],
  [41, 57, 60, 65], [43, 55, 59, 62], [45, 57, 60, 64], [45, 55, 60, 64],
  [41, 57, 60, 65], [43, 55, 59, 62], [40, 56, 59, 64], [40, 56, 59, 62],
]
/** 旋律：每小節 [第幾拍, 音高, 幾拍長] */
const tune: [number, number, number][][] = [
  [[0, 76, 1.5], [1.5, 72, 0.5], [2, 69, 1.5]], [[0.5, 72, 0.5], [1, 77, 1], [2, 76, 1.5]],
  [[0, 72, 1], [1.5, 67, 0.5], [2, 72, 0.5], [2.5, 74, 1]], [[0, 74, 2.5], [3, 71, 0.5]],
  [[0, 76, 1.5], [1.5, 79, 0.5], [2, 81, 1.5]], [[0, 77, 0.5], [0.5, 76, 0.5], [1, 72, 2]],
  [[0, 74, 1], [1, 77, 1], [2, 81, 1.5]], [[0, 80, 1.5], [2, 76, 1.5]],
  [[0, 81, 1], [1, 84, 0.5], [1.5, 81, 0.5], [2, 77, 1.5]], [[0, 79, 1], [1, 74, 1], [2, 71, 1.5]],
  [[0, 72, 0.5], [0.5, 76, 0.5], [1, 81, 2]], [[0, 79, 0.5], [0.5, 76, 0.5], [1, 72, 2]],
  [[0, 77, 1.5], [1.5, 76, 0.5], [2, 72, 1.5]], [[0, 74, 1], [1, 79, 1], [2, 83, 1.5]],
  [[0, 80, 2], [2.5, 76, 0.5], [3, 74, 0.5]], [[0, 71, 1], [1, 68, 1], [2, 64, 1.5]],
]
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

type Ctx = BaseAudioContext

/** 一個音：立刻響、慢慢消失 */
function note(c: Ctx, out: AudioNode, at: number, freq: number, long: number, gain: number, type: OscillatorType, attack = 0.005) {
  const o = c.createOscillator()
  const g = c.createGain()
  o.type = type
  o.frequency.value = freq
  g.gain.setValueAtTime(0, at)
  g.gain.linearRampToValueAtTime(gain, at + attack)
  g.gain.exponentialRampToValueAtTime(0.0001, at + long)
  o.connect(g).connect(out)
  o.start(at)
  o.stop(at + long + 0.05)
}

function noise(c: Ctx) {
  const b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate)
  const d = b.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  return b
}

/** 一陣濾過的雜音：腳步、落地、搖鈴 */
function hiss(c: Ctx, out: AudioNode, buf: AudioBuffer, at: number, long: number, gain: number, freq: number, q = 1, type: BiquadFilterType = 'bandpass') {
  const s = c.createBufferSource()
  const f = c.createBiquadFilter()
  const g = c.createGain()
  s.buffer = buf
  f.type = type
  f.frequency.value = freq
  f.Q.value = q
  g.gain.setValueAtTime(gain, at)
  g.gain.exponentialRampToValueAtTime(0.0001, at + long)
  s.connect(f).connect(g).connect(out)
  s.start(at, Math.random())
  s.stop(at + long + 0.05)
}

/** 鋸齒波低音：濾掉刺耳的高音 */
function bassline(c: Ctx, out: AudioNode, at: number, freq: number, long: number, gain: number) {
  const o = c.createOscillator()
  const f = c.createBiquadFilter()
  const g = c.createGain()
  o.type = 'sawtooth'
  o.frequency.value = freq
  f.type = 'lowpass'
  f.Q.value = 6
  f.frequency.setValueAtTime(720, at)
  f.frequency.exponentialRampToValueAtTime(180, at + long)
  g.gain.setValueAtTime(gain, at)
  g.gain.exponentialRampToValueAtTime(0.0001, at + long)
  o.connect(f).connect(g).connect(out)
  o.start(at)
  o.stop(at + long + 0.05)
}

/** 排好一個小節：合成器旋律、和弦墊底、八分音符低音與電子鼓。第二輪旋律休息，只留伴奏 */
export function playBar(c: Ctx, out: AudioNode, buf: AudioBuffer, bar: number, at: number) {
  const i = bar % chords.length
  const round = Math.floor(bar / chords.length) % 3
  const [bass, ...tones] = chords[i]
  if (round !== 1 || i >= 8)
    for (const [beat, pitch, long] of tune[i]) {
      const t = at + beat * BEAT
      note(c, out, t, hz(pitch), long * BEAT + 0.6, 0.085, 'triangle', 0.02)
      note(c, out, t, hz(pitch) * 1.006, long * BEAT + 0.4, 0.016, 'sawtooth', 0.03)
    }
  // 和弦墊底，慢慢進來
  for (const p of tones) note(c, out, at, hz(p), BEAT * 4.6, 0.026, 'triangle', 0.5)
  // 十六分音符的琶音
  for (let n = 0; n < 16; n++) note(c, out, at + n * BEAT * 0.25, hz(tones[[0, 1, 2, 1][n % 4]] + (n % 8 > 3 ? 24 : 12)), 0.16, n % 4 ? 0.011 : 0.018, 'square')
  for (let n = 0; n < 8; n++) bassline(c, out, at + n * BEAT * 0.5, hz(bass - 12 + (n % 4 === 3 ? 12 : 0)), BEAT * 0.45, 0.11)
  for (let n = 0; n < 4; n++) {
    note(c, out, at + n * BEAT, 58, 0.18, 0.2, 'sine')
    hiss(c, out, buf, at + (n + 0.5) * BEAT, 0.05, 0.022, 8200, 0.8, 'highpass')
  }
  for (const n of [1, 3]) hiss(c, out, buf, at + n * BEAT, 0.15, 0.06, 1900, 0.9)
}
export const BAR = BEAT * 4

export function playSfx(c: Ctx, out: AudioNode, buf: AudioBuffer, kind: Sfx, at: number) {
  const vary = 0.9 + Math.random() * 0.2
  switch (kind) {
    case 'stone':
      hiss(c, out, buf, at, 0.06, 0.16, 1500 * vary, 1.6)
      return note(c, out, at, 130 * vary, 0.06, 0.09, 'sine')
    case 'wood':
      hiss(c, out, buf, at, 0.05, 0.11, 700 * vary, 2)
      return note(c, out, at, 190 * vary, 0.1, 0.17, 'triangle')
    case 'metal':
      hiss(c, out, buf, at, 0.05, 0.1, 2400 * vary, 2.4)
      return note(c, out, at, 310 * vary, 0.16, 0.07, 'triangle')
    case 'jump': {
      const o = c.createOscillator()
      const g = c.createGain()
      o.type = 'triangle'
      o.frequency.setValueAtTime(260, at)
      o.frequency.exponentialRampToValueAtTime(620, at + 0.14)
      g.gain.setValueAtTime(0.16, at)
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.2)
      o.connect(g).connect(out)
      o.start(at)
      return o.stop(at + 0.22)
    }
    case 'land':
      hiss(c, out, buf, at, 0.12, 0.2, 420, 0.9)
      return note(c, out, at, 92, 0.13, 0.22, 'sine')
    case 'star':
      return [79, 83, 86, 91].forEach((p, i) => note(c, out, at + i * 0.07, hz(p), 0.5, 0.13, 'triangle'))
    case 'eat':
      for (const k of [0, 0.13, 0.27]) hiss(c, out, buf, at + k, 0.08, 0.26, 1000 * vary, 1.2)
      return note(c, out, at + 0.4, hz(79), 0.3, 0.09, 'sine')
    case 'chat':
      note(c, out, at, 620, 0.09, 0.13, 'sine')
      return note(c, out, at + 0.06, 880, 0.12, 0.1, 'sine')
    case 'open':
      hiss(c, out, buf, at, 0.16, 0.1, 2600, 0.8)
      return [67, 74].forEach((p, i) => note(c, out, at + i * 0.08, hz(p), 0.35, 0.1, 'triangle'))
    case 'bell':
      return [84, 91, 96].forEach((p, i) => note(c, out, at + i * 0.05, hz(p), 1.1, 0.07, 'sine'))
    case 'leaf':
      for (const k of [0, 0.09, 0.2, 0.3]) hiss(c, out, buf, at + k, 0.12, 0.12, 3800 + k * 3000, 0.8)
      return [88, 93].forEach((p, i) => note(c, out, at + 0.32 + i * 0.08, hz(p), 0.4, 0.09, 'triangle'))
    case 'penguin': {
      // 兩聲短短的「嘎」
      for (const [k, f0] of [[0, 330], [0.2, 390]]) {
        const o = c.createOscillator()
        const f = c.createBiquadFilter()
        const g = c.createGain()
        o.type = 'square'
        o.frequency.setValueAtTime(f0 * vary, at + k)
        o.frequency.exponentialRampToValueAtTime(f0 * 0.7 * vary, at + k + 0.15)
        f.type = 'bandpass'
        f.Q.value = 2.5
        f.frequency.value = 1100
        g.gain.setValueAtTime(0, at + k)
        g.gain.linearRampToValueAtTime(0.16, at + k + 0.02)
        g.gain.exponentialRampToValueAtTime(0.001, at + k + 0.17)
        o.connect(f).connect(g).connect(out)
        o.start(at + k)
        o.stop(at + k + 0.2)
      }
      return
    }
    case 'meow': {
      const o = c.createOscillator()
      const f = c.createBiquadFilter()
      const g = c.createGain()
      o.type = 'sawtooth'
      o.frequency.setValueAtTime(520 * vary, at)
      o.frequency.linearRampToValueAtTime(790 * vary, at + 0.14)
      o.frequency.linearRampToValueAtTime(470 * vary, at + 0.48)
      f.type = 'bandpass'
      f.Q.value = 3
      f.frequency.setValueAtTime(900, at)
      f.frequency.linearRampToValueAtTime(1900, at + 0.18)
      f.frequency.linearRampToValueAtTime(800, at + 0.48)
      g.gain.setValueAtTime(0, at)
      g.gain.linearRampToValueAtTime(0.2, at + 0.07)
      g.gain.linearRampToValueAtTime(0, at + 0.5)
      o.connect(f).connect(g).connect(out)
      o.start(at)
      return o.stop(at + 0.52)
    }
    case 'baa': {
      // 抖抖的「咩～」
      const o = c.createOscillator()
      const shake = c.createOscillator()
      const deep = c.createGain()
      const f = c.createBiquadFilter()
      const g = c.createGain()
      o.type = 'sawtooth'
      o.frequency.setValueAtTime(390 * vary, at)
      o.frequency.linearRampToValueAtTime(330 * vary, at + 0.6)
      shake.frequency.value = 13
      deep.gain.value = 24
      shake.connect(deep).connect(o.frequency)
      f.type = 'bandpass'
      f.Q.value = 1.8
      f.frequency.setValueAtTime(700, at)
      f.frequency.linearRampToValueAtTime(1500, at + 0.12)
      g.gain.setValueAtTime(0, at)
      g.gain.linearRampToValueAtTime(0.2, at + 0.06)
      g.gain.setValueAtTime(0.2, at + 0.4)
      g.gain.linearRampToValueAtTime(0, at + 0.66)
      o.connect(f).connect(g).connect(out)
      for (const s of [o, shake]) {
        s.start(at)
        s.stop(at + 0.7)
      }
      return
    }
    case 'firework':
      // 遠遠的一聲悶響，接著劈啪作響
      note(c, out, at, 62, 0.7, 0.2, 'sine')
      hiss(c, out, buf, at, 0.6, 0.12, 320, 0.7, 'lowpass')
      for (let i = 0; i < 12; i++) hiss(c, out, buf, at + 0.25 + Math.random() * 1.1, 0.05, 0.022, 3600 + Math.random() * 2600, 1.4)
      return
    case 'arcade':
      return [72, 76, 79, 84, 79, 84, 88].forEach((p, i) => note(c, out, at + i * 0.075, hz(p), 0.09, 0.05, 'square'))
    case 'gong':
      note(c, out, at, 146, 1.8, 0.2, 'sine')
      note(c, out, at, 221, 1.4, 0.08, 'sine')
      return note(c, out, at, 392, 0.9, 0.05, 'triangle')
    case 'emote':
      return note(c, out, at, 740 * vary, 0.14, 0.12, 'triangle')
  }
}

export interface StreetAudio {
  play: (kind: Sfx) => void
  /** 自己的位置：離河越近，水聲越大 */
  at: (x: number, z: number) => void
  destroy: () => void
}

/** 進入街道時開始；瀏覽器規定要先點一下或按鍵，之前是安靜的（見 useAudioUnlock） */
export function createStreetAudio(): StreetAudio {
  const { ctx: c, out } = mixer()
  silence(isQuiet())
  const buf = noise(c)
  const music = c.createGain()
  const sfx = c.createGain()
  music.connect(out)
  sfx.connect(out)
  // 旋律帶一點回音
  const wet = c.createDelay(1)
  const back = c.createGain()
  wet.delayTime.value = BEAT * 0.75
  back.gain.value = 0.24
  const song = c.createGain()
  song.connect(music)
  song.connect(wet).connect(back).connect(wet)
  back.connect(music)

  // 河水聲
  const water = c.createBufferSource()
  const soft = c.createBiquadFilter()
  const river = c.createGain()
  water.buffer = buf
  water.loop = true
  soft.type = 'lowpass'
  soft.frequency.value = 760
  river.gain.value = 0
  water.connect(soft).connect(river).connect(sfx)
  water.start()

  const levels = () => {
    const quiet = document.hidden ? 0 : 1
    music.gain.setTargetAtTime(getLevel('music') * quiet, c.currentTime, 0.15)
    sfx.gain.setTargetAtTime(getLevel('sfx') * quiet, c.currentTime, 0.08)
  }
  music.gain.value = 0
  sfx.gain.value = 0
  levels()
  listeners.add(levels)
  document.addEventListener('visibilitychange', levels)

  let bar = 0
  let rainy = false // 在霓虹街區，永遠是雨夜
  let next = 0
  let bird = 4
  const plan = () => {
    if (c.state !== 'running' || document.hidden) return
    const now = c.currentTime
    // 剛開始或停了一陣子：從現在接著播
    if (next < now) next = now + 0.1
    while (next < now + 0.6) {
      if (getLevel('music') > 0) playBar(c, song, buf, bar, next)
      bar++
      next += BAR
    }
    if (now < bird) return
    bird = now + 7 + Math.random() * 13
    // 白天有鳥叫，晚上是蟲鳴
    const night = rainy || skyAt().night > 0.5
    const top = (night ? 4100 : 2300) + Math.random() * 900
    const n = night ? 9 : 2 + Math.floor(Math.random() * 3)
    for (let i = 0; i < n; i++) note(c, sfx, now + 0.1 + i * (night ? 0.055 : 0.13), top * (1 + (i % 2) * (night ? 0.02 : 0.12)), night ? 0.04 : 0.1, night ? 0.012 : 0.03, 'sine', night ? 0.008 : 0.02)
  }
  const timer = setInterval(plan, 200)
  let last = 0
  let heard = -1

  return {
    play(kind) {
      // 還不能出聲時略過，不然解鎖後會一次全部播出來
      if (c.state !== 'running' || document.hidden) return
      playSfx(c, sfx, buf, kind, c.currentTime)
    },
    at(x, z) {
      if (c.currentTime - last < 0.2) return
      last = c.currentTime
      rainy = inNeon(x)
      // 霓虹街區一直聽得到雨聲，靠近河邊更大聲
      const v = floorAt(x) === null ? Math.round(Math.max(rainy ? 0.32 : 0, Math.max(0, 1 - ((rainy ? QUAY : RIVER.z) - z) / 420) ** 2) * 50) / 50 : 0
      if (v === heard) return
      heard = v
      river.gain.setTargetAtTime(v * 0.2, c.currentTime, 0.3)
    },
    destroy() {
      clearInterval(timer)
      silence(false) // 後台試聽語音用同一個喇叭
      listeners.delete(levels)
      document.removeEventListener('visibilitychange', levels)
      music.gain.setTargetAtTime(0, c.currentTime, 0.1)
      sfx.gain.setTargetAtTime(0, c.currentTime, 0.1)
      setTimeout(() => {
        water.stop()
        music.disconnect()
        sfx.disconnect()
      }, 600)
    },
  }
}
