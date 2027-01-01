import type { Sfx } from './streetAudio'

/** 街道裝飾的互動：按鈕寫什麼、會說什麼、有什麼聲音。3D 模型在 streetDecor.ts，商店預覽圖在 public/decor/ */
interface DecorInfo {
  /** 按鈕上的字 */
  verb: string
  sound: Sfx
  /** 互動時飛出來的東西 */
  bits: string[]
  /** 碰撞範圍：寬、深、高 */
  size: [number, number, number]
  /** r 是 0–9999 的隨機數，大家看到同一個結果 */
  say: (r: number) => string
}

const pick = (list: string[]) => (r: number) => list[r % list.length]
const SHEEP = ['咩～新年快樂！', '咩！2027 請多指教', '羊年要到了，喜氣羊羊～', '咩咩咩（毛很蓬，可以再摸一下）', '三羊開泰，遊戲大賣', '數到第幾隻羊你才要睡？', '咩～今年的 Bug 都被我吃掉了']

export const decorInfo: Record<string, DecorInfo> = {
  lantern: {
    verb: '🏮 點亮燈籠',
    sound: 'bell',
    bits: ['✨', '✨', '🔥'],
    size: [30, 26, 100],
    say: pick(['燈亮了，路就在前面', '平安順心', '今晚也要早點睡', '願你的遊戲一上架就大賣', '有燈的地方就是夜城']),
  },
  plant: {
    verb: '🌿 搖搖發財樹',
    sound: 'leaf',
    bits: ['🪙', '🍃', '🪙'],
    size: [36, 34, 92],
    say: pick(['掉下一枚幸運金幣！（是幻覺）', '財源滾滾來', '沙沙沙……', '再搖葉子要掉光了', '發財從存檔開始']),
  },
  cat: {
    verb: '🐱 摸摸招財貓',
    sound: 'meow',
    bits: ['❤️', '✨', '🪙'],
    size: [44, 38, 78],
    say: pick(['今日運勢：大吉！適合開新專案', '今日運勢：中吉，記得先備份', '今日運勢：小吉，會遇到好隊友', '今日運勢：吉，Bug 會自己現形', '今日運勢：末吉，先吃根香腸吧', '喵～']),
  },
  arcade: {
    verb: '🕹️ 玩一局',
    sound: 'arcade',
    bits: ['👾', '⭐', '💥'],
    size: [52, 48, 112],
    say: (r) => (r >= 9500 ? `${(r * 10).toLocaleString('zh-TW')} 分！破紀錄！` : r < 800 ? '第一關就輸了……再來一次！' : `GAME OVER　${(r * 10).toLocaleString('zh-TW')} 分`),
  },
  helper: {
    verb: '💬 跟小腸腸聊天',
    sound: 'open',
    bits: ['❤️', '✨', '🎵'],
    size: [34, 30, 92],
    say: pick(['嘿嘿，好舒服', '看我的！左三圈，右三圈', '烤架上學來的舞步', '最喜歡你了！', '夜城的事都可以問我']),
  },
  // 樓層主人的分身：畫成紙片人，沒有 3D 模型
  host: {
    verb: '💬 聊聊',
    sound: 'open',
    bits: ['💬', '✨', '🎵'],
    size: [30, 24, 78],
    say: pick(['歡迎光臨！']),
  },
  penguin: {
    verb: '🐧 跟企鵝打招呼',
    sound: 'penguin',
    bits: ['❄️', '🐟', '❄️'],
    size: [32, 28, 74],
    say: pick(['嘎！歡迎光臨', '有帶魚嗎？', '請走紅毯，小心地滑', '冰屋冷氣永遠十八度', '今天也要搖搖擺擺地前進', '主人在忙著做遊戲，嘎']),
  },
  kitty: {
    verb: '🐈 摸摸貓咪',
    sound: 'meow',
    bits: ['❤️', '🐾', '✨'],
    size: [32, 32, 64],
    say: pick(['喵～（瞇起眼睛）', '呼嚕呼嚕呼嚕……', '再摸一下就要收費了', '（翻肚，但這是陷阱）', '魚是我的，企鵝也是我的', '喵？你有預約嗎']),
  },
  sheep: {
    verb: '🐑 摸摸小羊',
    sound: 'baa',
    bits: ['❤️', '✨', '🧧'],
    size: [34, 36, 56],
    say: pick(SHEEP),
  },
  'sheep-dark': {
    verb: '🐑 摸摸小羊',
    sound: 'baa',
    bits: ['❤️', '✨', '🧧'],
    size: [34, 36, 56],
    say: pick(SHEEP),
  },
  kumquat: {
    verb: '🍊 摘一顆金桔',
    sound: 'leaf',
    bits: ['🍊', '🧧', '✨'],
    size: [32, 30, 76],
    say: pick(['大吉大利！', '金桔到手，好運跟著走', '紅包是空的，祝福是滿的', '2027 平安順心', '新專案一路長紅']),
  },
  statue: {
    verb: '🌭 拜一拜銅像',
    sound: 'gong',
    bits: ['✨', '🌭', '✨'],
    size: [60, 50, 118],
    say: pick(['香腸保佑你專案準時完成', '心誠則靈，腸腸久久', '銅像對你眨了眨眼', '鎮街之寶，百 Bug 不侵', '香腸大人收到你的願望了']),
  },
}

/** 沒有這種裝飾（例如網站還沒更新）時不顯示 */
export const hasDecorModel = (code: string) => Object.hasOwn(decorInfo, code)
