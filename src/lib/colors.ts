/** 行程顏色（key 存在資料庫） */
export const eventColors: { key: string; label: string; hex: string }[] = [
  { key: 'red', label: '番茄紅', hex: '#d93f3f' },
  { key: 'pink', label: '櫻花粉', hex: '#e8758a' },
  { key: 'orange', label: '橘子', hex: '#ef6c2f' },
  { key: 'yellow', label: '香蕉黃', hex: '#e8b520' },
  { key: 'green', label: '抹茶綠', hex: '#2fa86b' },
  { key: 'teal', label: '湖水綠', hex: '#14918a' },
  { key: 'blue', label: '天空藍', hex: '#2f8fdf' },
  { key: 'indigo', label: '靛藍', hex: '#4a5bd1' },
  { key: 'violet', label: '夜城紫', hex: '#8b7bff' },
  { key: 'purple', label: '葡萄紫', hex: '#9b3bbf' },
  { key: 'gray', label: '石墨灰', hex: '#6b6f80' },
]

export const colorHex = (key: string | null | undefined) =>
  eventColors.find((c) => c.key === key)?.hex ?? '#8b7bff'
