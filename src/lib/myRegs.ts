/**
 * 這台裝置報名過的票券代碼：沒登入也能在「我的報名」找回票券。
 * 只在這台裝置送出報名，或自己按「加到我的報名」時才存；單純打開別人的票券不會存。
 */
const KEY = 'nc_my_tickets'
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

export function deviceTickets(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && UUID.test(x)).slice(0, 50) : []
  } catch {
    return []
  }
}

const write = (list: string[]) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, 50)))
  } catch {
    // 無痕模式等情況存不了，不影響報名
  }
}

export const saveDeviceTicket = (token: string) => write([token, ...deviceTickets().filter((t) => t !== token)])
export const removeDeviceTicket = (token: string) => write(deviceTickets().filter((t) => t !== token))
