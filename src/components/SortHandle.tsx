import type { HTMLAttributes } from 'react'
import { GripVertical } from 'lucide-react'

/** 拖曳排序的把手（搭配 useDragSort 的 handleProps） */
export default function SortHandle({ size = 16, ...props }: { size?: number } & HTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className="sort-handle" title="拖曳調整順序" aria-label="拖曳調整順序，或按上下鍵移動" {...props}>
      <GripVertical size={size} />
    </button>
  )
}
