import {
  CaptureUpdateAction,
  exportToCanvas,
  getNonDeletedElements,
  isInvisiblySmallElement,
  newElementWith,
  reconcileElements,
} from '@excalidraw/excalidraw'
import type {
  AppState,
  BinaryFileData,
  BinaryFiles,
  Collaborator,
  ExcalidrawImperativeAPI,
  SocketId,
} from '@excalidraw/excalidraw/types'
import type { ExcalidrawElement, FileId, OrderedExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { supabase } from '../../lib/supabase'
import { joinPrivate } from '../../lib/online'
import { PHOTO_BUCKET } from '../../lib/receipts'
import { boardFolder } from '../../lib/boards'

export type SaveState = 'saved' | 'saving' | 'error' | 'gone'

interface Peer {
  /** 每個分頁一個，同一人開兩個分頁算兩個 */
  id: string
  userId: string
}

interface Pointer {
  x: number
  y: number
  tool: 'pointer' | 'laser'
}

interface Message {
  from: string
  els?: OrderedExcalidrawElement[]
  p?: Pointer
  b?: 'up' | 'down'
  sel?: string[]
}

interface Callbacks {
  onSave: (s: SaveState) => void
  onPeers: (peers: Peer[]) => void
  /** 沒有即時頻道的權限（還沒執行 0051） */
  onRealtime: (ok: boolean) => void
  onError: (text: string) => void
}

const SAVE_AFTER = 1200
const SAVE_AT_MOST = 5000
const PULL_EVERY = 30_000
const PREVIEW_EVERY = 60_000
/** 免費方案單則廣播上限 256 KB，超過的靠定期讀取補上 */
const MESSAGE_LIMIT = 200_000
const UPLOAD_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']

/**
 * 多人時放慢傳送：n 個人同時動，每輪會產生 n×n 則訊息。
 * 免費方案全站每秒 100 則，這裡把一個白板控制在大約 30 則以內。
 */
const sendInterval = (people: number) => Math.max(200, people * people * 35)

const keyOf = (e: ExcalidrawElement) => `${e.version}:${e.versionNonce}`
const byIndex = (a: ExcalidrawElement, b: ExcalidrawElement) => ((a.index ?? '') < (b.index ?? '') ? -1 : 1)
const hasFile = (e: ExcalidrawElement) => e.type === 'image' && !e.isDeleted && !!e.fileId

/** 和畫布上游標同一個顏色；算法照白板元件（它沒有提供設定顏色的方法） */
export function peerColor(userId: string) {
  let hash = 0
  for (let i = 0; i < userId.length; i++) hash = (hash << 5) - hash + userId.charCodeAt(i)
  return `hsl(${(Math.abs(hash) % 37) * 10}, 100%, 83%)`
}

/** 一個開著的白板：讀取、儲存、多人同步與圖片 */
export class BoardSync {
  private readonly boardId: string
  private readonly me: string
  private readonly cb: Callbacks
  private api: ExcalidrawImperativeAPI | null = null
  private channel: RealtimeChannel | null = null
  private leave: (() => void) | null = null
  private disposed = false

  /** 別人已經知道的版本（自己送過，或從別人收到） */
  private known = new Map<string, string>()
  private outbox = new Map<string, OrderedExcalidrawElement>()
  private unsaved = new Map<string, OrderedExcalidrawElement>()
  private last: { els: readonly OrderedExcalidrawElement[]; files: BinaryFiles } = { els: [], files: {} }

  private peers: Peer[] = []
  private people = new Map<SocketId, Collaborator>()
  private pointer: { p: Pointer; b: 'up' | 'down' } | null = null
  private selection = ''

  private sendTimer: ReturnType<typeof setTimeout> | undefined
  private saveTimer: ReturnType<typeof setTimeout> | undefined
  private firstUnsaved = 0
  private saving: Promise<void> | null = null
  private pulledAt: string | null = null
  private pullTimer: ReturnType<typeof setInterval> | undefined
  private joinTimer: ReturnType<typeof setTimeout> | undefined
  private previewTimer: ReturnType<typeof setInterval> | undefined
  private previewDirty = false

  /** 已經在這個白板資料夾裡的圖片 */
  private stored = new Set<string>()
  private uploading = new Set<string>()
  private loading = new Map<string, number>()

  constructor(boardId: string, userId: string, cb: Callbacks) {
    this.boardId = boardId
    this.me = `${userId}|${crypto.randomUUID().slice(0, 8)}`
    this.cb = cb
  }

  // ───── 讀取 ─────

  async load(): Promise<OrderedExcalidrawElement[]> {
    const els = await this.fetch(null)
    for (const e of els) this.known.set(e.id, keyOf(e))
    return els.sort(byIndex)
  }

  private async fetch(since: string | null) {
    const { data, error } = await supabase.rpc('whiteboard_load', { p_board: this.boardId, p_since: since })
    if (error) throw error
    const r = data as { at: string; elements: OrderedExcalidrawElement[] }
    this.pulledAt = r.at
    return r.elements
  }

  /** 補上漏掉的變動：剛連線、斷線後、切回分頁，以及有別人在的時候每 30 秒 */
  private async pull() {
    if (!this.api || !this.pulledAt || this.disposed) return
    // 往前多抓 10 秒，避免剛好卡在交易提交的空檔
    const since = new Date(new Date(this.pulledAt).getTime() - 10_000).toISOString()
    try {
      this.apply(await this.fetch(since))
    } catch {
      // 下一輪再試
    }
  }

  /** 畫布準備好之後開始同步 */
  start(api: ExcalidrawImperativeAPI) {
    if (this.disposed || this.api) return
    this.api = api
    this.leave = joinPrivate(
      `nc-board:${this.boardId}`,
      this.me,
      (c) => {
        this.channel = c
        c.on('broadcast', { event: 'm' }, ({ payload }) => this.receive(payload as Message))
        c.on('presence', { event: 'sync' }, () => this.syncPeers(Object.keys(c.presenceState())))
      },
      (state) => {
        this.cb.onRealtime(state !== 'denied')
        if (state !== 'joined') return
        void this.pull()
        // 別人在我進來前一刻的修改，最慢 5 秒後才會存進資料庫
        clearTimeout(this.joinTimer)
        this.joinTimer = setTimeout(() => void this.pull(), SAVE_AT_MOST + 2000)
      },
    )
    this.pullTimer = setInterval(() => {
      if (this.peers.length && document.visibilityState === 'visible') void this.pull()
    }, PULL_EVERY)
    this.previewTimer = setInterval(() => void this.savePreview(), PREVIEW_EVERY)
    document.addEventListener('visibilitychange', this.onVisibility)
    window.addEventListener('beforeunload', this.onUnload)
    this.fetchImages(api.getSceneElements())
  }

  private onVisibility = () => {
    if (document.visibilityState === 'visible') void this.pull()
    else void this.save()
  }

  private onUnload = (e: BeforeUnloadEvent) => {
    if (this.unsaved.size || this.saving || this.uploading.size) e.preventDefault()
  }

  // ───── 自己的修改 ─────

  onChange(els: readonly OrderedExcalidrawElement[], state: AppState, files: BinaryFiles) {
    if (this.disposed) return
    this.last = { els, files }
    let changed = false
    for (const e of els) {
      const key = keyOf(e)
      if (this.known.get(e.id) === key) continue
      // 剛按下滑鼠、還沒有大小的物件先不送
      if (!this.known.has(e.id) && (e.isDeleted || isInvisiblySmallElement(e))) continue
      this.known.set(e.id, key)
      this.outbox.set(e.id, e)
      this.unsaved.set(e.id, e)
      changed = true
    }
    if (changed) {
      this.previewDirty = true
      this.queueSave()
    }
    const selection = Object.keys(state.selectedElementIds).slice(0, 30).join()
    if (selection !== this.selection) {
      this.selection = selection
      changed = true
    }
    if (changed) this.queueSend()
    this.uploadImages(els, files)
  }

  onPointer(p: Pointer, b: 'up' | 'down') {
    this.pointer = { p: { ...p, x: Math.round(p.x), y: Math.round(p.y) }, b }
    this.queueSend()
  }

  // ───── 即時傳送 ─────

  private queueSend() {
    if (!this.peers.length) {
      // 沒有別人在看就不用送；之後進來的人會從資料庫讀
      this.outbox.clear()
      return
    }
    this.sendTimer ??= setTimeout(() => this.send(), sendInterval(this.peers.length + 1))
  }

  private send() {
    clearTimeout(this.sendTimer)
    this.sendTimer = undefined
    if (!this.channel || !this.peers.length) return
    const batches: OrderedExcalidrawElement[][] = [[]]
    let size = 0
    for (const e of this.outbox.values()) {
      const n = new Blob([JSON.stringify(e)]).size
      if (n > MESSAGE_LIMIT) continue
      if (size + n > MESSAGE_LIMIT) {
        batches.push([])
        size = 0
      }
      batches[batches.length - 1].push(e)
      size += n
    }
    this.outbox.clear()
    for (const els of batches) {
      const payload: Message = {
        from: this.me,
        sel: this.selection ? this.selection.split(',') : [],
        ...(els.length ? { els } : {}),
        ...(this.pointer ? { p: this.pointer.p, b: this.pointer.b } : {}),
      }
      void this.channel.send({ type: 'broadcast', event: 'm', payload })
    }
  }

  private receive(m: Message) {
    if (this.disposed || !this.api || m.from === this.me) return
    if (m.els?.length) this.apply(m.els)
    const id = m.from as SocketId
    this.people.set(id, {
      ...this.people.get(id),
      ...(m.p ? { pointer: { ...m.p, renderCursor: true }, button: m.b } : {}),
      selectedElementIds: Object.fromEntries((m.sel ?? []).map((x) => [x, true as const])),
    })
    this.showPeople()
  }

  private apply(els: OrderedExcalidrawElement[]) {
    const fresh = els.filter((e) => this.known.get(e.id) !== keyOf(e))
    if (!fresh.length || !this.api || this.disposed) return
    const merged = reconcileElements(
      this.api.getSceneElementsIncludingDeleted(),
      fresh as unknown as Parameters<typeof reconcileElements>[1],
      this.api.getAppState(),
    )
    const now = new Map(merged.map((e) => [e.id, keyOf(e)]))
    // 採用了對方的版本才記成已知；自己的比較新就維持待送出
    for (const e of fresh) {
      if (now.get(e.id) !== keyOf(e)) continue
      this.known.set(e.id, keyOf(e))
      this.outbox.delete(e.id)
      this.unsaved.delete(e.id)
    }
    this.previewDirty = true
    this.api.updateScene({ elements: merged, captureUpdate: CaptureUpdateAction.NEVER })
    this.fetchImages(merged)
  }

  // ───── 在場的人 ─────

  private syncPeers(ids: string[]) {
    if (this.disposed) return
    this.peers = ids.filter((id) => id !== this.me).map((id) => ({ id, userId: id.split('|')[0] }))
    for (const id of this.people.keys()) if (!ids.includes(id)) this.people.delete(id)
    this.cb.onPeers(this.peers)
    this.showPeople()
  }

  private names = new Map<string, string>()

  /** 游標旁邊顯示的名字 */
  setNames(names: Map<string, string>) {
    this.names = names
    this.showPeople()
  }

  private showPeople() {
    if (!this.api || this.disposed) return
    const collaborators = new Map(
      [...this.people].map(([id, c]): [SocketId, Collaborator] => {
        const userId = id.split('|')[0]
        return [id, { ...c, id: userId, username: this.names.get(userId) ?? '夥伴' }]
      }),
    )
    this.api.updateScene({ collaborators })
  }

  /** 移到某個人的游標位置；對方還沒動過滑鼠就回傳 false */
  goTo(peerId: string) {
    const p = this.people.get(peerId as SocketId)?.pointer
    if (!p || !this.api) return false
    const s = this.api.getAppState()
    this.api.updateScene({
      appState: { scrollX: s.width / 2 / s.zoom.value - p.x, scrollY: s.height / 2 / s.zoom.value - p.y },
    })
    return true
  }

  // ───── 儲存 ─────

  private queueSave() {
    const now = Date.now()
    this.firstUnsaved ||= now
    this.cb.onSave('saving')
    clearTimeout(this.saveTimer)
    const wait = Math.min(SAVE_AFTER, Math.max(0, this.firstUnsaved + SAVE_AT_MOST - now))
    this.saveTimer = setTimeout(() => void this.save(), wait)
  }

  save(): Promise<void> {
    clearTimeout(this.saveTimer)
    // 上一次還在存就排在後面
    if (this.saving) return this.saving.then(() => (this.unsaved.size ? this.save() : undefined))
    if (!this.unsaved.size) return Promise.resolve()
    const batch = this.unsaved
    this.unsaved = new Map()
    this.firstUnsaved = 0
    this.saving = this.write(batch).finally(() => {
      this.saving = null
    })
    return this.saving
  }

  private async write(batch: Map<string, OrderedExcalidrawElement>) {
    const { error } = await supabase.rpc('whiteboard_save', { p_board: this.boardId, p_elements: [...batch.values()] })
    if (!error) {
      if (!this.unsaved.size) this.cb.onSave('saved')
      return
    }
    // 白板已經被刪除，再試也不會成功
    if (error.code === '23503') {
      this.cb.onSave('gone')
      return
    }
    for (const [id, e] of batch) if (!this.unsaved.has(id)) this.unsaved.set(id, e)
    this.cb.onSave('error')
    if (!this.disposed) this.saveTimer = setTimeout(() => void this.save(), 5000)
  }

  private async savePreview() {
    if (!this.previewDirty) return
    this.previewDirty = false
    try {
      const { els, files } = this.last
      const visible = getNonDeletedElements(els)
      let preview: string | null = null
      if (visible.length) {
        const canvas = await exportToCanvas({
          elements: visible,
          files,
          appState: { exportBackground: true, viewBackgroundColor: '#ffffff', exportWithDarkMode: false },
          maxWidthOrHeight: 480,
          exportPadding: 24,
        })
        const small = [0.7, 0.35].map((q) => canvas.toDataURL('image/jpeg', q)).find((x) => x.length <= 100_000)
        if (!small) return
        preview = small
      }
      await supabase.from('whiteboards').update({ preview }).eq('id', this.boardId)
    } catch {
      // 縮圖只是輔助，畫不出來就維持舊的
    }
  }

  // ───── 圖片 ─────

  private path = (fileId: string) => `${boardFolder(this.boardId)}/${fileId}`

  private uploadImages(els: readonly ExcalidrawElement[], files: BinaryFiles) {
    for (const e of els) {
      if (!hasFile(e) || e.type !== 'image') continue
      const id = e.fileId as FileId
      if (this.stored.has(id)) {
        // 同一張圖片再放一次：不用重新上傳，補上標記就好（等這次 onChange 結束再改畫面）
        if (e.status !== 'saved') setTimeout(() => this.markSaved(id), 0)
        continue
      }
      const file = files[id]
      if (!file || this.uploading.has(id)) continue
      this.uploading.add(id)
      void this.upload(file).then(
        () => {
          this.stored.add(id)
          this.uploading.delete(id)
          this.markSaved(id)
        },
        (err: Error) => {
          this.cb.onError(`圖片上傳失敗：${err.message}，10 秒後重試`)
          setTimeout(() => {
            this.uploading.delete(id)
            if (!this.disposed) this.uploadImages(this.last.els, this.last.files)
          }, 10_000)
        },
      )
    }
  }

  private async upload(file: BinaryFileData) {
    let blob = await (await fetch(file.dataURL)).blob()
    if (!UPLOAD_TYPES.includes(blob.type)) blob = await toPng(file.dataURL)
    const { error } = await supabase.storage
      .from(PHOTO_BUCKET)
      .upload(this.path(file.id), blob, { contentType: blob.type })
    // 同一張圖片已經上傳過
    if (error && !/exists/i.test(error.message)) throw error
  }

  /** 上傳完成才標成 saved，別人看到這個標記才去下載 */
  private markSaved(fileId: string) {
    if (!this.api || this.disposed) return
    const els = this.api
      .getSceneElementsIncludingDeleted()
      .map((e) => (e.type === 'image' && e.fileId === fileId && e.status !== 'saved' ? newElementWith(e, { status: 'saved' }) : e))
    this.api.updateScene({ elements: els, captureUpdate: CaptureUpdateAction.NEVER })
  }

  private fetchImages(els: readonly ExcalidrawElement[]) {
    const have = this.api?.getFiles() ?? {}
    for (const e of els) {
      if (!hasFile(e) || e.type !== 'image' || e.status !== 'saved') continue
      const id = e.fileId as FileId
      if (have[id] || this.loading.has(id)) continue
      this.loading.set(id, 0)
      void this.download(id)
    }
  }

  private async download(id: FileId) {
    const { data } = await supabase.storage.from(PHOTO_BUCKET).download(this.path(id))
    if (this.disposed) return
    if (!data) {
      const tries = (this.loading.get(id) ?? 0) + 1
      this.loading.set(id, tries)
      if (tries < 5) setTimeout(() => void this.download(id), 2000 * tries)
      return
    }
    this.stored.add(id)
    const dataURL = await toDataURL(data)
    if (this.disposed) return
    this.api?.addFiles([
      { id, dataURL: dataURL as BinaryFileData['dataURL'], mimeType: data.type as BinaryFileData['mimeType'], created: Date.now() },
    ])
    this.last = { ...this.last, files: this.api?.getFiles() ?? this.last.files }
  }

  // ───── 離開 ─────

  dispose() {
    if (this.disposed) return
    this.send()
    this.disposed = true
    clearTimeout(this.sendTimer)
    clearTimeout(this.joinTimer)
    clearInterval(this.pullTimer)
    clearInterval(this.previewTimer)
    document.removeEventListener('visibilitychange', this.onVisibility)
    window.removeEventListener('beforeunload', this.onUnload)
    this.leave?.()
    void this.save()
    void this.savePreview()
  }
}

function toDataURL(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result as string)
    r.onerror = () => reject(r.error)
    r.readAsDataURL(blob)
  })
}

/** 空間只收一般圖片格式，SVG 等先轉成 PNG */
async function toPng(url: string): Promise<Blob> {
  const img = new Image()
  img.src = url
  await img.decode()
  const canvas = document.createElement('canvas')
  const scale = Math.min(4, 1440 / Math.max(img.width, img.height, 1))
  canvas.width = Math.max(1, Math.round(img.width * scale))
  canvas.height = Math.max(1, Math.round(img.height * scale))
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'))
  if (!blob) throw new Error('無法讀取這張圖片')
  return blob
}
