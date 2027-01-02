import {
  Bell,
  Bot,
  CalendarDays,
  ChartColumn,
  CheckSquare,
  CircleUserRound,
  ClipboardList,
  Coins,
  ConciergeBell,
  Flame,
  FolderKanban,
  FolderOpen,
  Gamepad2,
  Globe,
  History,
  IdCard,
  Joystick,
  LayoutDashboard,
  LayoutGrid,
  Megaphone,
  Package,
  PanelsTopLeft,
  Presentation,
  Rocket,
  Ticket,
  UserSearch,
  Users,
  Vote,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import type { Role } from './supabase'

/**
 * 所有功能的清單，左側選單與「所有功能」頁共用。
 * 新增頁面時在這裡加一筆，兩邊都會出現；縮圖畫在 components/FeatureThumb.tsx，沒畫的會先用圖示代替。
 */
export type FeatureGroup = 'community' | 'work' | 'admin' | 'public'

export interface Feature {
  to: string
  label: string
  /** 「所有功能」頁上的一句說明 */
  about: string
  icon: LucideIcon
  group: FeatureGroup
  /** 看得到的身份 */
  roles: 'all' | 'staff' | 'admin'
  end?: boolean
  /** 不放進左側選單（選單上另有入口，或從別頁進入） */
  hidden?: boolean
}

export const FEATURES_PATH = '/features'

const features: Feature[] = [
  { to: '/', label: '總覽', about: '今天的待辦、行程和收支', icon: LayoutDashboard, group: 'work', roles: 'staff', end: true },
  { to: FEATURES_PATH, label: '所有功能', about: '用縮圖找功能', icon: LayoutGrid, group: 'work', roles: 'all' },
  { to: '/news', label: '最新消息', about: '公告和社群文章', icon: Megaphone, group: 'community', roles: 'all' },
  { to: '/ai', label: '工具人 AI', about: '問夜城的事，AI 用整理好的資料回答', icon: Bot, group: 'community', roles: 'all' },
  { to: '/polls', label: '投票', about: '一起決定主題、時間和地點', icon: Vote, group: 'community', roles: 'all' },
  { to: '/surveys', label: '問卷', about: '填問卷，收集大家的意見', icon: ClipboardList, group: 'community', roles: 'all' },
  { to: '/works', label: '作品牆', about: '成員做的遊戲和作品', icon: Joystick, group: 'community', roles: 'all' },
  { to: '/projects', label: '活動專案', about: '每場活動的進度、預算和報名', icon: FolderKanban, group: 'work', roles: 'staff' },
  { to: '/todos', label: '待辦', about: '拖曳卡片，追蹤誰在做什麼', icon: CheckSquare, group: 'work', roles: 'staff' },
  { to: '/calendar', label: '行事曆', about: '活動、會議和 Discord 行程', icon: CalendarDays, group: 'work', roles: 'staff' },
  { to: '/boards', label: '白板', about: '無限畫布，一起貼便利貼和畫流程', icon: Presentation, group: 'work', roles: 'staff' },
  { to: '/ledger', label: '記帳', about: '收支、帳戶、代墊和還款', icon: Wallet, group: 'work', roles: 'staff' },
  { to: '/equipment', label: '器材借用', about: '登記借出和歸還', icon: Package, group: 'work', roles: 'staff' },
  { to: '/desk', label: 'Discord 服務台', about: '建議箱、住客申請和定期提醒', icon: ConciergeBell, group: 'work', roles: 'staff' },
  { to: '/street', label: '夜城街道', about: '和在線的人一起散步、吃香腸', icon: Gamepad2, group: 'community', roles: 'all' },
  { to: '/coins', label: '夜幣', about: '簽到、做任務、逛商店', icon: Coins, group: 'community', roles: 'all' },
  { to: '/activity', label: '編輯紀錄', about: '誰在什麼時候改了什麼', icon: History, group: 'work', roles: 'staff' },
  { to: '/resources', label: '資料區', about: '雲端資料夾和常用連結', icon: FolderOpen, group: 'admin', roles: 'admin' },
  { to: '/insights', label: '數據洞察', about: '網站流量和成員活躍度', icon: ChartColumn, group: 'admin', roles: 'admin' },
  { to: '/engagement', label: '活躍成員', about: '互動最多的人，挑進活動邀請名單', icon: Flame, group: 'admin', roles: 'admin' },
  { to: '/newcomers', label: '可疑新成員', about: '看剛加入 Discord 的人有沒有異常', icon: UserSearch, group: 'admin', roles: 'admin' },
  { to: '/members', label: '成員管理', about: '審核成員、調整身份和夜幣', icon: Users, group: 'admin', roles: 'admin' },
  { to: '/settings', label: '通知設定', about: 'Discord 通知、同步和官網資料', icon: Bell, group: 'admin', roles: 'admin' },
  { to: '/site-editor', label: '官網編輯器', about: '拖曳區塊，編排官網首頁', icon: PanelsTopLeft, group: 'admin', roles: 'admin', hidden: true },
  { to: '/card', label: '夜城名片', about: '給人掃 QR Code，加入 Discord 和社群', icon: IdCard, group: 'admin', roles: 'admin', hidden: true },
  { to: '/me', label: '個人頁面', about: '我的資料、徽章和夜幣明細', icon: CircleUserRound, group: 'community', roles: 'all', hidden: true },
  { to: '/my', label: '我的報名', about: '報名狀態、付款和入場票券', icon: Ticket, group: 'public', roles: 'all', hidden: true },
  { to: '/site', label: '公開官網', about: '訪客看到的夜城', icon: Globe, group: 'public', roles: 'all', hidden: true },
  { to: '/changelog', label: '開發日誌', about: '每個版本更新了什麼', icon: Rocket, group: 'public', roles: 'all', hidden: true },
]

/** 這個身份看得到的所有功能 */
export const featuresFor = (role: Role | null | undefined) =>
  features.filter(
    (f) => f.roles === 'all' || role === 'admin' || (f.roles === 'staff' && role === 'member'),
  )
