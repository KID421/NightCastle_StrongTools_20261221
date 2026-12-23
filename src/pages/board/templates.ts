import { convertToExcalidrawElements, FONT_FAMILY } from '@excalidraw/excalidraw'
import type { BoardTemplate } from '../../lib/boards'

type Skeleton = NonNullable<Parameters<typeof convertToExcalidrawElements>[0]>[number]

export const stickyColors = [
  { name: '黃色', value: '#ffe98a' },
  { name: '粉紅', value: '#ffc2d9' },
  { name: '橘色', value: '#ffd0a1' },
  { name: '綠色', value: '#c0efb4' },
  { name: '藍色', value: '#b5e0ff' },
  { name: '紫色', value: '#d9ccff' },
]
const [YELLOW, PINK, ORANGE, GREEN, BLUE, PURPLE] = stickyColors.map((c) => c.value)

export const STICKY = 200
export const INK = '#1e1e2e'
export const FONT = FONT_FAMILY.Nunito

/** 便利貼：沒有外框的色塊，雙擊就能打字 */
export const sticky = (x: number, y: number, color: string, text = '', size = STICKY): Skeleton => ({
  type: 'rectangle',
  x,
  y,
  width: size,
  height: size,
  strokeColor: 'transparent',
  backgroundColor: color,
  fillStyle: 'solid',
  roughness: 0,
  ...(text ? { label: { text, fontSize: 20, fontFamily: FONT, strokeColor: INK } } : {}),
})

const title = (x: number, y: number, text: string, fontSize = 36): Skeleton => ({
  type: 'text',
  x,
  y,
  text,
  fontSize,
  fontFamily: FONT,
  strokeColor: INK,
})

const panel = (x: number, y: number, width: number, height: number, color: string): Skeleton => ({
  type: 'rectangle',
  x,
  y,
  width,
  height,
  strokeColor: color,
  backgroundColor: '#f8f8fb',
  fillStyle: 'solid',
  strokeWidth: 2,
  roughness: 0,
  roundness: { type: 3 },
})

function columns(heading: string, cols: { name: string; line: string; note: string; hint: string }[]): Skeleton[] {
  return [
    title(0, -90, heading),
    ...cols.flatMap((c, i) => {
      const x = i * 300
      return [panel(x, 0, 270, 560, c.line), title(x + 24, 22, c.name, 24), sticky(x + 35, 80, c.note, c.hint)]
    }),
  ]
}

export function templateElements(id: BoardTemplate) {
  let list: Skeleton[] = []
  if (id === 'brainstorm') {
    const around: [number, number, string][] = [
      [-420, -260, YELLOW],
      [-100, -330, PINK],
      [220, -260, GREEN],
      [-420, 90, BLUE],
      [-100, 160, ORANGE],
      [220, 90, PURPLE],
    ]
    list = [
      {
        type: 'ellipse',
        x: -160,
        y: -80,
        width: 320,
        height: 170,
        strokeColor: '#6b5ce0',
        backgroundColor: '#ece8ff',
        fillStyle: 'solid',
        roughness: 0,
        label: { text: '在這裡寫主題', fontSize: 28, fontFamily: FONT, strokeColor: INK },
      },
      ...around.map(([x, y, c]) => sticky(x, y, c, '點子')),
    ]
  } else if (id === 'kanban') {
    list = columns('分工看板', [
      { name: '要做', line: '#f0746b', note: YELLOW, hint: '寫下工作\n和負責人' },
      { name: '進行中', line: '#f2a93b', note: BLUE, hint: '開始後\n拖到這裡' },
      { name: '完成', line: '#3ec47e', note: GREEN, hint: '做完了！' },
    ])
  } else if (id === 'retro') {
    list = columns('活動回顧', [
      { name: '做得好', line: '#3ec47e', note: GREEN, hint: '哪些要\n繼續保持？' },
      { name: '可以改進', line: '#f0746b', note: PINK, hint: '哪裡\n卡住了？' },
      { name: '下次試試', line: '#4aa3e8', note: BLUE, hint: '有什麼\n新點子？' },
    ])
  } else if (id === 'flow') {
    const steps = ['報到', '開場', '主要活動', '抽獎', '合照散場']
    list = [
      title(0, -90, '活動流程'),
      ...steps.map(
        (text, i): Skeleton => ({
          type: 'rectangle',
          id: `step-${i}`,
          x: i * 260,
          y: 0,
          width: 180,
          height: 90,
          strokeColor: '#6b5ce0',
          backgroundColor: '#ece8ff',
          fillStyle: 'solid',
          roughness: 0,
          roundness: { type: 3 },
          label: { text, fontSize: 24, fontFamily: FONT, strokeColor: INK },
        }),
      ),
      ...steps.slice(1).map(
        (_, i): Skeleton => ({
          type: 'arrow',
          x: i * 260 + 184,
          y: 45,
          width: 72,
          height: 0,
          strokeColor: INK,
          roughness: 0,
          start: { id: `step-${i}` },
          end: { id: `step-${i + 1}` },
        }),
      ),
      ...steps.map((_, i) => sticky(i * 260 + 10, 130, i % 2 ? BLUE : YELLOW, '時間\n負責人', 160)),
    ]
  }
  return convertToExcalidrawElements(list, { regenerateIds: true })
}
