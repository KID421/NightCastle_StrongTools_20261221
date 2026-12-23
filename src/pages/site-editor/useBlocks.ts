import { useCallback, useReducer } from 'react'
import { moveItem } from '../../lib/dragSort'
import type { Block } from '../../lib/site'

interface State {
  past: Block[][]
  blocks: Block[]
  future: Block[][]
  /** 上一次改的欄位與時間，連續打字併成一次復原 */
  last: { field: string; at: number } | null
  /** 內容被整批換掉時加一，圖文編輯器要重新載入 */
  epoch: number
}
type Action =
  | { type: 'reset'; blocks: Block[] }
  | { type: 'change'; make: (blocks: Block[]) => Block[]; field?: string; at: number; replace?: boolean }
  | { type: 'undo' }
  | { type: 'redo' }

const MAX_HISTORY = 100
const MERGE_WITHIN = 1500

function reduce(s: State, a: Action): State {
  switch (a.type) {
    case 'reset':
      return { past: [], blocks: a.blocks, future: [], last: null, epoch: s.epoch + 1 }
    case 'change': {
      const blocks = a.make(s.blocks)
      if (blocks === s.blocks) return s
      const merge = a.field && s.last?.field === a.field && a.at - s.last.at < MERGE_WITHIN
      return {
        past: merge ? s.past : [...s.past.slice(1 - MAX_HISTORY), s.blocks],
        blocks,
        future: [],
        last: a.field ? { field: a.field, at: a.at } : null,
        epoch: a.replace ? s.epoch + 1 : s.epoch,
      }
    }
    case 'undo': {
      const prev = s.past.at(-1)
      if (!prev) return s
      return { past: s.past.slice(0, -1), blocks: prev, future: [s.blocks, ...s.future], last: null, epoch: s.epoch + 1 }
    }
    case 'redo': {
      const [next, ...future] = s.future
      if (!next) return s
      return { past: [...s.past, s.blocks], blocks: next, future, last: null, epoch: s.epoch + 1 }
    }
  }
}

/** 官網區塊的編輯狀態，含復原與重做 */
export function useBlocks() {
  const [s, dispatch] = useReducer(reduce, { past: [], blocks: [], future: [], last: null, epoch: 0 })

  const change = useCallback(
    (make: (blocks: Block[]) => Block[], opts: { field?: string; replace?: boolean } = {}) =>
      dispatch({ type: 'change', make, at: Date.now(), ...opts }),
    [],
  )
  const patch = useCallback(
    (id: string, p: Partial<Block>, field?: string) =>
      change((list) => list.map((b) => (b.id === id ? { ...b, ...p } : b)), { field: field && `${id}.${field}` }),
    [change],
  )
  const move = useCallback((from: number, to: number) => change((list) => moveItem(list, from, to)), [change])
  const reset = useCallback((blocks: Block[]) => dispatch({ type: 'reset', blocks }), [])
  const undo = useCallback(() => dispatch({ type: 'undo' }), [])
  const redo = useCallback(() => dispatch({ type: 'redo' }), [])

  return { blocks: s.blocks, epoch: s.epoch, canUndo: s.past.length > 0, canRedo: s.future.length > 0, change, patch, move, reset, undo, redo }
}
