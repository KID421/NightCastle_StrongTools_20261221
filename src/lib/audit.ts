import type { Account, AuditEntry, Profile, Project } from './supabase'
import { accountKinds } from './finance'

type Row = Record<string, unknown>

/** 記帳的四張表（0012） */
export const financeTables: Record<string, string> = {
  transactions: '收支',
  accounts: '帳戶',
  reimbursements: '還款',
  account_transfers: '帳戶轉帳',
}

/** 全站所有會留紀錄的項目（0027） */
export const auditTables: Record<string, string> = {
  todos: '待辦',
  calendar_events: '行程',
  projects: '活動專案',
  project_budget_lines: '活動預算',
  project_posts: '文章',
  ticket_types: '票種',
  discount_codes: '折扣碼',
  registrations: '報名',
  project_invites: '邀請名單',
  seat_tables: '座位安排',
  menu_items: '菜單',
  invoices: '電子發票',
  surveys: '問卷',
  polls: '投票',
  jam_themes: 'Game Jam 主題',
  jam_teams: 'Game Jam 隊伍',
  works: '作品牆',
  raffle_prizes: '抽獎獎項',
  raffle_winners: '中獎紀錄',
  raffle_guests: '抽獎手動名單',
  raffle_exclusions: '不參加抽獎',
  raffle_settings: '抽獎設定',
  whiteboards: '白板',
  equipment: '器材',
  equipment_loans: '器材借用',
  street_sounds: '街道語音',
  shop_items: '夜幣商店商品',
  shop_orders: '周邊兌換',
  quest_settings: '夜幣任務設定',
  street_events: '街道活動',
  street_mutes: '街道禁聲',
  street_spots: '街道佈告欄',
  street_floors: '開發大樓樓層',
  street_avatars: '街道自訂角色',
  ...financeTables,
  profiles: '成員',
  app_settings: '平台設定',
  site_layouts: '官網排版',
  notify_settings: '通知設定',
  resource_links: '資料區',
  ai_docs: 'AI 資料',
  ai_settings: '工具人 AI 設定',
  discord_sync: 'Discord 同步設定',
  bot_settings: 'Discord 服務台設定',
  bot_reminders: '定期提醒',
}

export const auditActions: Record<AuditEntry['action'], { label: string; tone: string }> = {
  insert: { label: '新增', tone: 'pos' },
  update: { label: '修改', tone: 'warn' },
  delete: { label: '刪除', tone: 'neg' },
}

const fieldLabels: Record<string, string> = {
  amount: '金額',
  kind: '收支',
  category: '類別',
  note: '備註',
  occurred_on: '日期',
  account_id: '帳戶',
  paid_by: '代墊者',
  reimbursement_id: '還款狀態',
  project: '活動',
  payment_method: '付款方式',
  attachments: '圖片',
  name: '名稱',
  opening_balance: '開帳餘額',
  archived: '封存',
  sort: '排序',
  member_id: '成員',
  paid_on: '還款日',
  from_account: '轉出帳戶',
  to_account: '轉入帳戶',
  moved_on: '轉帳日',
  // 0027 之後
  title: '標題',
  channel_name: '頻道',
  mention_name: '標記對象',
  schedule: '時間',
  adult: '18 禁',
  suggest_thread_id: '建議討論串',
  resident_role_id: '住客申請標記的身分組',
  resident_rules: '樓層規範',
  reminders_enabled: '自動提醒',
  remind_title: '提醒標題',
  remind_text: '提醒內容',
  remind_text_adult: '提醒內容（18 禁）',
  description: '說明',
  status: '狀態',
  priority: '優先度',
  due_date: '截止日',
  assignee_ids: '負責人',
  lead_ids: '負責人',
  member_ids: '隊員',
  guests: '其他隊員',
  project_id: '活動',
  location: '地點',
  location_url: '地圖連結',
  starts_time: '開始時間',
  ends_time: '結束時間',
  starts_at: '開始',
  ends_at: '結束',
  all_day: '全天',
  color: '顏色',
  starts_on: '開始日',
  ends_on: '結束日',
  budget: '總預算',
  cover: '封面',
  is_public: '公開到官網',
  public_summary: '官網簡介',
  body: '內文',
  photos: '照片',
  pinned: '置頂',
  happened_on: '文章日期',
  price: '價格',
  capacity: '名額',
  active: '啟用',
  sale_starts_at: '開賣時間',
  sale_ends_at: '停售時間',
  code: '代碼',
  value: '折扣',
  max_uses: '使用上限',
  ticket_ids: '適用票種',
  expires_at: '到期',
  reg_enabled: '開放報名',
  reg_slug: '報名網址',
  reg_intro: '報名介紹',
  reg_notice: '報名重要資訊',
  invite_message: '邀請訊息',
  seats: '椅子',
  meal_open: '開放點餐',
  meal_deadline: '點餐截止',
  meal_note: '點餐說明',
  meal_offset: '報名費折抵餐點',
  meal_min: '每人低消',
  offsettable: '可折抵、計入低消',
  plan_options: '自動帶入的報名方案',
  reg_deadline: '報名截止',
  reg_account_id: '入帳帳戶',
  reg_waitlist: '候補',
  reg_open: '免登入報名',
  reg_questions: '報名問題',
  reg_refund_policy: '退費規定',
  reg_offline_pay: 'ATM／超商付款',
  reg_offline_days: '付款期限（天）',
  reg_pay_method: '收款方式',
  reg_transfer_info: '匯款帳戶',
  jam_enabled: 'Game Jam 工具',
  jam_theme: '主題',
  jam_starts_at: 'Jam 開始',
  jam_ends_at: 'Jam 結束',
  jam_criteria: '評分項目',
  jam_voting_open: '主題投票',
  jam_theme_revealed: '公布主題',
  jam_judging_open: '開放評分',
  jam_results_public: '公布結果',
  tagline: '一句話介紹',
  credits: '製作團隊',
  event_name: 'Game Jam 名稱',
  review_note: '退回原因',
  game_title: '作品名稱',
  play_url: '試玩連結',
  links: '其他平台連結',
  repo_url: '原始碼連結',
  video_url: '影片連結',
  submitted_at: '提交時間',
  ticket_name: '票種',
  checked_in_at: '報到',
  answers: '報名選項',
  refund_amount: '退費金額',
  refund_method: '退費方式',
  refund_status: '退費狀態',
  invoice_no: '發票號碼',
  allowance_total: '折讓金額',
  void_reason: '作廢原因',
  keeper_id: '保管人',
  notes: '備註',
  photo: '照片',
  equipment_id: '器材',
  borrower_id: '借用人',
  purpose: '用途',
  due_on: '歸還期限',
  return_note: '歸還狀況',
  questions: '題目',
  options: '選項',
  audience: '對象',
  anonymous: '匿名',
  one_response: '每人一次',
  closes_at: '截止時間',
  thank_you: '結束語',
  multi: '可複選',
  max_choices: '最多選幾項',
  show_results: '結果公布時機',
  closed: '已截止',
  display_name: '名稱',
  role: '身份',
  avatar_hidden: '頭像',
  discord_guild_id: 'Discord 伺服器',
  default_role: '新登入者身份',
  guest_features: '對一般成員開放其他功能',
  site_open: '對外開放官網',
  invoice_enabled: '自動開立發票',
  site_title: '官網名稱',
  site_tagline: '官網標語',
  site_about: '官網介紹',
  site_links: '官網連結',
  enabled: '啟用',
  events: '通知項目',
  media_folder_url: '活動雲端連結',
  icon: '圖示',
  url: '連結',
  digest_hour: '每日提醒時間',
  site_url: '網站網址',
  webhook_url: 'Webhook 網址',
  published: '發布內容',
  path: '語音檔',
  costume: '全街變裝',
  goal: '巨大香腸翻面次數',
  channel_ids: '公告頻道',
  events_public: '官網顯示活動',
  posts_public: '公告公開到官網',
  counts_public: '官網顯示人數',
  source: '來源',
  source_url: '來源連結',
  source_author: '來源作者',
  volume: '音量',
  stock: '總數量',
  per_person: '每人最多',
  checkin: '每日簽到',
  streak_bonus: '連續 7 天加送',
  survey: '問卷獎勵',
  poll: '投票獎勵',
  event: '活動獎勵',
  sausage: '香腸任務獎勵',
  sausage_goal: '香腸任務根數',
  daily_cap: '每天上限',
  quantity: '數量',
  sponsor: '贊助',
  allow_repeat: '中過獎的人也能抽',
  name_style: '大螢幕名字',
  claimed_at: '領獎',
  until: '禁聲到',
  content: '內容',
  instructions: '回答方式',
  zone_name: '招牌',
  emoji: '表情',
  intro: '介紹',
  feed: '顯示的資訊',
  user_daily: '每人每天題數',
  total_daily: '全站每天題數',
}

const statusLabels: Record<string, Record<string, string>> = {
  project_invites: { todo: '未發送', sent: '已發送', joined: '已報名', declined: '不參加' },
  todos: { todo: '待處理', doing: '進行中', done: '已完成' },
  projects: { planning: '籌備中', active: '進行中', done: '已結束', archived: '已封存' },
  registrations: {
    pending: '待付款',
    paid: '已付款',
    free: '免費',
    cancelled: '已取消',
    refunded: '已退費',
    waitlist: '候補',
  },
  invoices: { pending: '待開立', issued: '已開立', failed: '開立失敗', void: '已作廢' },
  surveys: { draft: '草稿', open: '開放中', closed: '已關閉' },
  works: { pending: '待審核', approved: '已上架', rejected: '需要修改' },
  raffle_winners: { won: '中獎', forfeited: '不在場' },
  equipment: { available: '可借用', maintenance: '送修中', retired: '已報廢' },
  shop_orders: { owned: '已擁有', pending: '待領取', done: '已領取', cancelled: '已取消' },
  equipment_loans: { reserved: '已預約', out: '已借出', returned: '已歸還', cancelled: '已取消' },
}
const enumLabels: Record<string, Record<string, string>> = {
  schedule: { monday: '每週一', monthly: '每月 1 號', half_monthly: '每月 15 號', second_sat: '每月第二個週六' },
  costume: { none: '不變裝', party: '派對帽', santa: '聖誕帽', sausage: '全街香腸人' },
  role: { pending: '待審核', guest: '一般成員', member: '夥伴', admin: '管理員' },
  avatar_hidden: { true: '預設圖', false: 'Discord 頭像' },
  default_role: { pending: '待審核', guest: '一般成員' },
  priority: { '0': '無', '1': '低', '2': '中', '3': '高' },
  audience: { public: '任何人', community: '一般成員以上', staff: '只有夥伴', admin: '只有管理員' },
  show_results: { always: '隨時', voted: '投票後', closed: '截止後' },
  refund_method: { card: '綠界刷退', transfer: '匯款', cash: '現金', other: '其他' },
  refund_status: { pending: '待匯回', done: '已匯回' },
  name_style: { discord: 'Discord 名稱', masked: '暱稱隱藏中間字', full: '完整暱稱' },
}

const peopleFields = new Set(['assignee_ids', 'lead_ids', 'member_ids', 'keeper_id', 'borrower_id'])
const moneyFields = new Set(['price', 'budget', 'refund_amount', 'allowance_total'])
/** 內容太長或是圖文格式，只說「已更新」 */
const richFields = new Set([
  'body',
  'description',
  'questions',
  'options',
  'events',
  'reg_questions',
  'reg_intro',
  'reg_notice',
  'reg_transfer_info',
  'site_links',
  'site_about',
  'cover',
  'photo',
  'color',
  'ticket_ids',
  'webhook_url',
  'media_folder_url',
  'icon',
  'url',
  'path',
  'channel_ids',
  'published',
  'content',
  'instructions',
])

// 不顯示的技術欄位
const hidden = new Set(['id', 'created_by', 'created_at', 'updated_at'])

export interface AuditContext {
  accounts: Account[]
  members: Profile[]
  projects?: Pick<Project, 'id' | 'name'>[]
}

const money = (v: unknown) => `NT$ ${Number(v ?? 0).toLocaleString('zh-TW')}`

function fmt(field: string, v: unknown, table: string, ctx: AuditContext): string {
  if (field === 'until' && !v) return '直到解除'
  if (v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0 && field !== 'attachments'))
    return '（空白）'
  if (field === 'status') return statusLabels[table]?.[String(v)] ?? String(v)
  if (enumLabels[field]) return enumLabels[field][String(v)] ?? String(v)
  if (table === 'shop_items' && field === 'price') return `${Number(v).toLocaleString('zh-TW')} 夜幣`
  if (moneyFields.has(field)) return money(v)
  if (peopleFields.has(field)) {
    const ids = Array.isArray(v) ? v : [v]
    return ids.map((id) => ctx.members.find((m) => m.id === id)?.display_name ?? '未知成員').join('、')
  }
  switch (field) {
    case 'amount':
    case 'opening_balance':
      return money(v)
    case 'account_id':
    case 'from_account':
    case 'to_account':
    case 'reg_account_id':
      return ctx.accounts.find((a) => a.id === v)?.name ?? '已刪除的帳戶'
    case 'paid_by':
    case 'member_id':
      return ctx.members.find((m) => m.id === v)?.display_name ?? '未知成員'
    case 'reimbursement_id':
      return '已還款'
    case 'project_id':
      return ctx.projects?.find((p) => p.id === v)?.name ?? '其他活動'
    case 'photos':
    case 'attachments':
      return `${(v as unknown[]).length} 張`
    case 'digest_hour':
      return `${String(v).padStart(2, '0')}:00`
    case 'kind':
      if (table === 'discount_codes') return v === 'percent' ? '百分比' : '固定金額'
      return table === 'accounts' ? (accountKinds[v as string] ?? String(v)) : v === 'income' ? '收入' : '支出'
    case 'volume':
      return `${Math.round(Number(v) * 100)}%`
    default:
      if (typeof v === 'boolean') return v ? '是' : '否'
      if (Array.isArray(v)) return v.join('、')
      if (typeof v === 'object') return '已設定'
      // 時間戳記換成當地時間
      if (/^\d{4}-\d\d-\d\dT/.test(String(v)))
        return new Date(String(v)).toLocaleString('zh-TW', {
          hour12: false,
          year: 'numeric',
          month: 'numeric',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
      return String(v)
  }
}

/** 一筆紀錄的簡短描述，例如：支出「餐飲」NT$ 1,850 */
export function describeRecord(e: AuditEntry, ctx: AuditContext) {
  const r = (e.new_data ?? e.old_data ?? {}) as Row
  switch (e.table_name) {
    case 'transactions':
      return `${r.kind === 'income' ? '收入' : '支出'}「${r.category}」${money(r.amount)}${r.project ? `（${r.project}）` : ''}`
    case 'accounts':
      return `帳戶「${r.name}」`
    case 'reimbursements':
      return `還款給 ${fmt('member_id', r.member_id, '', ctx)} ${money(r.amount)}`
    case 'account_transfers':
      return `${fmt('account_id', r.from_account, '', ctx)} → ${fmt('account_id', r.to_account, '', ctx)} ${money(r.amount)}`
    case 'app_settings':
    case 'site_layouts':
    case 'notify_settings':
    case 'discord_sync':
    case 'bot_settings':
    case 'quest_settings':
    case 'ai_settings':
      return ''
    case 'bot_reminders':
      return r.channel_name ? `「#${r.channel_name}」` : ''
    case 'raffle_settings': {
      const name = ctx.projects?.find((p) => p.id === r.project_id)?.name
      return name ? `（${name}）` : ''
    }
    default: {
      const project = ctx.projects?.find((p) => p.id === r.project_id)?.name
      return `「${e.label ?? '未命名'}」${project ? `（${project}）` : ''}`
    }
  }
}

/** 點紀錄要開哪一頁；刪掉的、沒有單獨頁面的回傳 null */
export function auditPath(e: AuditEntry): string | null {
  if (e.action === 'delete') return null
  const r = (e.new_data ?? {}) as Row
  const id = e.record_id
  const inProject = (tab: string) => (r.project_id ? `/projects/${r.project_id}${tab}` : null)
  switch (e.table_name) {
    case 'todos':
      return `/todos?open=${id}`
    case 'calendar_events':
      return `/calendar?open=${id}`
    case 'projects':
      return `/projects/${id}`
    case 'project_budget_lines':
      return inProject('')
    case 'project_posts':
      return inProject(`?tab=posts&post=${id}`) ?? `/news?post=${id}`
    case 'ticket_types':
    case 'discount_codes':
    case 'invoices':
      return inProject('?tab=reg')
    case 'registrations':
      return inProject(`?tab=reg&reg=${id}`)
    case 'project_invites':
      return inProject('?tab=invite')
    case 'seat_tables':
      return inProject('?tab=seats')
    case 'menu_items':
      return inProject('?tab=meals')
    case 'jam_themes':
    case 'jam_teams':
      return inProject('?tab=jam')
    case 'raffle_prizes':
    case 'raffle_winners':
    case 'raffle_guests':
    case 'raffle_exclusions':
    case 'raffle_settings':
      return inProject('?tab=draw')
    case 'surveys':
      return `/surveys/${id}`
    case 'polls':
      return `/polls?open=${id}`
    case 'works':
      return `/works?open=${id}`
    case 'resource_links':
      return '/resources'
    case 'bot_settings':
      return '/desk?tab=settings'
    case 'bot_reminders':
      return '/desk?tab=reminders'
    case 'ai_docs':
      return '/ai?tab=docs'
    case 'ai_settings':
      return '/ai?tab=settings'
    case 'whiteboards':
      return `/boards/${id}`
    case 'equipment':
      return `/equipment?item=${id}`
    case 'street_sounds':
    case 'street_events':
    case 'street_mutes':
    case 'street_spots':
    case 'street_floors':
    case 'street_avatars':
      return '/street'
    case 'site_layouts':
      return '/site'
    case 'shop_items':
    case 'shop_orders':
    case 'quest_settings':
      return '/coins?tab=admin'
    case 'equipment_loans':
      return `/equipment?loan=${id}`
    case 'transactions':
      return `/ledger?txn=${id}`
    case 'accounts':
    case 'account_transfers':
      return '/ledger?tab=accounts'
    case 'reimbursements':
      return '/ledger?tab=advances'
    default:
      return null
  }
}

export interface AuditChange {
  field: string
  /** 沒有舊值＝只說「已更新」，不列內容 */
  from?: string
  to: string
}

/** 修改了哪些欄位 */
export function describeChanges(e: AuditEntry, ctx: AuditContext): AuditChange[] {
  if (e.action !== 'update') return []
  const o = (e.old_data ?? {}) as Row
  const n = (e.new_data ?? {}) as Row
  // 收支的活動名稱已經由 project 顯示，不重複列 project_id
  const skip = (f: string) => hidden.has(f) || (f === 'project_id' && e.table_name in financeTables)
  return e.changed
    .filter((f) => !skip(f))
    .map((f): AuditChange => {
      if (f === 'reimbursement_id')
        return { field: '還款狀態', from: o[f] ? '已還款' : '待還款', to: n[f] ? '已還款' : '待還款' }
      const field = fieldLabels[f] ?? f
      if (richFields.has(f) || o[f] === '__long__' || n[f] === '__long__') return { field, to: '已更新' }
      if (f === 'claimed_at') return { field, to: n[f] ? '已領獎' : '取消領獎' }
      if (f === 'checked_in_at') return { field, to: n[f] ? '已報到' : '取消報到' }
      return { field, from: fmt(f, o[f], e.table_name, ctx), to: fmt(f, n[f], e.table_name, ctx) }
    })
    .filter((c) => c.from !== c.to)
}
