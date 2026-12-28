import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import { useRealtime } from './realtime'

export interface StreetSound {
  id: string
  name: string
  /** bucket 裡的檔名；builtin: 開頭＝ public/sounds/ 的內建檔案 */
  path: string
  volume: number
  active: boolean
  sort: number
}

const BUCKET = 'street-sounds'
const BUILTIN = 'builtin:'
const MAX_BYTES = 2 * 1024 * 1024
const MAX_SECONDS = 15
const VOICES = 3 // 同一個人最多同時疊 3 個聲音，連打時舊的會淡出
const VOLUME_KEY = 'nc_street_volume'

/** 街道語音清單（0031）；sounds 為 null＝讀取中 */
export function useStreetSounds() {
  const [sounds, setSounds] = useState<StreetSound[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(async () => {
    const { data, error } = await supabase.from('street_sounds').select('*').order('sort').order('created_at')
    setError(error?.message ?? null)
    setSounds((data as StreetSound[]) ?? [])
  }, [])
  useEffect(() => {
    void load()
  }, [load])
  useRealtime('street_sounds', load)
  return { sounds, error, reload: load }
}

// ---------- 播放 ----------
let ctx: AudioContext | undefined
let master: GainNode | undefined
let limiter: DynamicsCompressorNode | undefined
let speaker: GainNode | undefined
const buffers = new Map<string, Promise<AudioBuffer>>()
const voices = new Map<string, { source: AudioBufferSourceNode; gain: GainNode }[]>()

export const getVolume = () => {
  const v = Number(localStorage.getItem(VOLUME_KEY) ?? 0.8)
  return v >= 0 && v <= 1 ? v : 0.8
}
export function setVolume(v: number) {
  localStorage.setItem(VOLUME_KEY, String(v))
  if (master) master.gain.value = v
}

/** 全部靜音：語音、音樂、音效一起 */
export function silence(on: boolean) {
  audio()
  speaker!.gain.value = on ? 0 : 1
}

/** 共用的音訊環境；out 是所有聲音最後經過的限幅器 */
export function mixer() {
  const c = audio()
  return { ctx: c, out: limiter! }
}

function audio() {
  if (!ctx) {
    ctx = new AudioContext()
    master = ctx.createGain()
    master.gain.value = getVolume()
    // 很多人同時播放時壓住音量，避免破音
    limiter = ctx.createDynamicsCompressor()
    speaker = ctx.createGain()
    master.connect(limiter).connect(speaker).connect(ctx.destination)
  }
  return ctx
}

/** 瀏覽器規定要先有點擊或按鍵才能出聲；回傳是否已經可以播放 */
export function useAudioUnlock() {
  const [ready, setReady] = useState(true)
  useEffect(() => {
    const c = audio()
    const update = () => setReady(c.state === 'running')
    const unlock = () => {
      if (c.state !== 'running') void c.resume().catch(() => {})
    }
    update()
    c.addEventListener('statechange', update)
    const events = ['pointerup', 'touchend', 'keydown']
    events.forEach((e) => window.addEventListener(e, unlock))
    return () => {
      c.removeEventListener('statechange', update)
      events.forEach((e) => window.removeEventListener(e, unlock))
    }
  }, [])
  return ready
}

async function fetchSound(path: string) {
  if (path.startsWith(BUILTIN)) {
    const res = await fetch(`./sounds/${path.slice(BUILTIN.length)}`)
    if (!res.ok) throw new Error('找不到內建語音檔')
    return res.arrayBuffer()
  }
  const { data, error } = await supabase.storage.from(BUCKET).download(path)
  if (error) throw error
  return data.arrayBuffer()
}

/** 下載並解碼，同一個檔案只做一次 */
export function loadSound(path: string) {
  let b = buffers.get(path)
  if (!b) {
    b = fetchSound(path).then((raw) => audio().decodeAudioData(raw))
    buffers.set(path, b)
    b.catch(() => buffers.delete(path)) // 失敗的下次再試
  }
  return b
}

/** owner：誰播的，用來限制同一個人疊太多聲音。delay：秒 */
export async function playSound(sound: Pick<StreetSound, 'path' | 'volume'>, owner: string, delay = 0) {
  const buffer = await loadSound(sound.path)
  const c = audio()
  // 還不能出聲時直接略過，不然解鎖後會一次全部播出來
  if (c.state !== 'running') return
  const source = c.createBufferSource()
  const gain = c.createGain()
  source.buffer = buffer
  gain.gain.value = sound.volume
  source.connect(gain).connect(master!)
  const mine = voices.get(owner) ?? []
  voices.set(owner, mine)
  const voice = { source, gain }
  mine.push(voice)
  source.onended = () => {
    const i = mine.indexOf(voice)
    if (i >= 0) mine.splice(i, 1)
  }
  const at = c.currentTime + delay
  source.start(at)
  if (mine.length > VOICES) {
    const old = mine.shift()!
    old.gain.gain.setTargetAtTime(0, at, 0.02)
    old.source.stop(at + 0.12)
  }
}

// ---------- 後台管理 ----------
const mimes: Record<string, string> = {
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  webm: 'audio/webm',
}
export const SOUND_ACCEPT = Object.keys(mimes)
  .map((e) => `.${e}`)
  .join(',')
export const SOUND_HINT = `MP3、WAV、OGG、M4A、AAC、WebM，${MAX_SECONDS} 秒、2 MB 以內`

/** 檢查並上傳語音檔，回傳檔名 */
export async function uploadSound(file: File) {
  const ext = (file.name.split('.').pop() ?? '').toLowerCase()
  if (!mimes[ext]) throw new Error(`不支援的格式，請用 ${SOUND_HINT}`)
  if (file.size > MAX_BYTES) throw new Error('檔案超過 2 MB')
  let seconds: number
  try {
    seconds = (await audio().decodeAudioData(await file.arrayBuffer())).duration
  } catch {
    throw new Error('這個檔案無法播放，請換一個')
  }
  if (seconds > MAX_SECONDS) throw new Error(`語音長度要在 ${MAX_SECONDS} 秒以內`)
  const path = `${crypto.randomUUID()}.${ext}`
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, file, { contentType: mimes[ext], cacheControl: '31536000' })
  if (error) throw error
  return path
}

/** 刪除不再使用的檔案；內建的跳過 */
export async function removeSoundFile(path: string) {
  if (!path.startsWith(BUILTIN)) await supabase.storage.from(BUCKET).remove([path])
}
