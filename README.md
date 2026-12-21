# NightCastle_StrongTools_20261221
夜城超強工具平台 2026.12.21

夜城夥伴內部使用的工具平台：Discord 登入、後台、待辦、行事曆、記帳，之後加入活動報名與金流。

- 前端：React + TypeScript（Vite），部署在 GitHub Pages
- 後端：Supabase（登入、資料庫、權限）
- 網址：https://kid421.github.io/NightCastle_StrongTools_20261221/

## 第一次設定

### 1. Supabase 資料庫
到 Supabase 專案的 **SQL Editor**，依序貼上 `supabase/migrations/` 裡的 SQL 檔並執行：
1. `0001_profiles_and_roles.sql`：使用者與角色
2. `0002_todos_calendar_ledger.sql`：待辦、行事曆、記帳
3. `0003_ensure_profile.sql`：登入時自動補建帳號資料
4. `0004_grants.sql`：開放資料表給已登入使用者（新版 Supabase 必須）
5. `0005_todo_order_event_color.sql`：待辦拖曳排序、行程顏色
6. `0006_priority_realtime.sql`：待辦優先度、付款方式、即時同步
7. `0007_accounts_advances.sql`：資產帳戶、成員代墊、還款、帳戶間轉帳
8. `0008_receipts.sql`：收據圖片（Supabase Storage 私人空間）
9. `0009_projects.sql`：活動專案與預算（會把既有收支的「活動／專案」名稱自動建成活動專案）
10. `0010_discord_notify.sql`：Discord 通知（啟用 Supabase 的 pg_net 與 pg_cron；執行後到網站「通知設定」貼上 Discord Webhook 網址）
11. `0011_registrations.sql`：活動報名、票種、報到與綠界付款
12. `0012_audit_log.sql`：記帳操作紀錄（收支、帳戶、還款、轉帳的新增／修改／刪除自動留存，無法竄改）
13. `0013_multi_assignees_posts.sql`：待辦與活動專案可設定多位負責人（Discord 通知會提及所有人）、活動日誌與照片空間 `project-photos`
14. `0014_blog_server_names.sql`：活動日誌改為圖文編輯器（封面、HTML 內容）、平台設定 `app_settings`（夜城伺服器 ID）、登入時同步伺服器暱稱
15. `0015_news_tags_mentions.sql`：最新消息（與日誌共用 `project_posts`，`project_id` 為空）、置頂、標籤與標記欄位、Discord 通知（新消息、被標記）

### 綠界付款（活動報名收費才需要）
1. Supabase Dashboard → **Edge Functions** → **Deploy a new function** → **Via Editor**。
2. 函式名稱填 `ecpay`，把 `supabase/functions/ecpay/index.ts` 的內容整個貼上，按 **Deploy**。
3. 部署後進入函式的 **Details**（或 Settings），把 **Verify JWT**（或 Enforce JWT Verification）關掉並儲存（綠界通知不會帶登入憑證，函式自己用檢查碼驗證）。
4. 沒有設定任何密鑰時會使用綠界公開的**測試商店**，可用測試信用卡 `4311-9522-2222-2222`、任意有效期限、安全碼任意三碼、簡訊驗證碼 `1234` 付款。
5. 正式收款時，到 **Edge Functions → Secrets** 新增：`ECPAY_MERCHANT_ID`、`ECPAY_HASH_KEY`、`ECPAY_HASH_IV`（綠界廠商後台提供），以及 `ECPAY_STAGE` = `0`。

### 2. Discord 登入
1. 到 [Discord Developer Portal](https://discord.com/developers/applications) 建立 Application。
2. 在 **OAuth2** 頁面複製 Client ID、重設並複製 Client Secret。
3. 在 OAuth2 的 **Redirects** 加入 `https://<你的專案代號>.supabase.co/auth/v1/callback`。
4. 回到 Supabase：**Authentication > Sign In / Providers > Discord**，開啟並貼上 Client ID 與 Secret。
5. Supabase **Authentication > URL Configuration**：
   - Site URL：`https://kid421.github.io/NightCastle_StrongTools_20261221/`
   - Redirect URLs 加入上面網址，以及本機測試用的 `http://localhost:5173/**`

### 3. GitHub Pages
1. Repo **Settings > Pages**，Source 選 **GitHub Actions**。
2. Repo **Settings > Secrets and variables > Actions** 新增兩個 secret（值在 Supabase **Project Settings > API**）：
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`（anon / publishable key，不是 service_role）
3. 推到 `main` 就會自動部署。

## 功能
- **活動專案**：每場活動一頁，集中該活動的待辦、行程、收支；總預算或分類預算，對照實際支出（超支標紅）；狀態（籌備中／進行中／已結束／已封存）、負責人、日期地點
- **記帳操作紀錄**：記帳的「操作紀錄」分頁列出誰在何時新增、修改、刪除了哪一筆，修改會顯示「舊值 → 新值」；可依成員、動作、項目篩選；每筆收支的編輯面板也能看該筆的修改歷史
- **多位負責人**：待辦和活動專案的負責人可以複選，第一位是主要負責人；「我的待辦」與篩選都會算到每一位
- **Emoji 選擇器**：待辦、行程、活動專案、日誌的標題與說明旁都有笑臉按鈕，可挑選 emoji 插入游標位置，會記住最近使用
- **活動日誌**：活動專案的「活動日誌」分頁像部落格一樣：文章卡片列表（最新一篇放大）、閱讀頁（封面、閱讀時間、上一篇／下一篇）、全螢幕圖文編輯器（Tiptap）：大小標題、粗體／斜體／底線／刪除線／螢光筆、連結、清單、引用、程式碼、分隔線、置中、插入圖片（可貼上或拖曳）、YouTube 影片、emoji，支援 Markdown 快捷輸入（`## `、`- `、`> `）與 Ctrl+S 儲存；另可附相簿。顯示前會過濾 HTML，影片只允許 YouTube
- **夜城伺服器暱稱**：管理員在「通知設定」頁填入夜城 Discord 伺服器 ID 後，夥伴登入時名字與頭像會改用他在伺服器裡的暱稱與伺服器頭像（登入時多授權 `guilds.members.read`）
- **最新消息**：側邊選單「最新消息」與總覽頁上方卡片；管理員可置頂；發布時通知 Discord
- **@ 標記與 # 標籤**：日誌與消息裡輸入 `@` 選夥伴（會在 Discord 通知被標記的人）、輸入 `#標籤`（可從選單挑既有標籤，或打完按空白自動變標籤）；列表可依標籤篩選。Markdown 標題要在 `#` 後加空白，標籤則緊接文字，兩者不會混淆
- **Markdown**：編輯器可切換「用 Markdown 編輯」，也能直接貼上 Markdown 文字自動轉換格式
- **手機 App（PWA）**：可加到手機主畫面全螢幕使用（側邊欄「安裝到手機主畫面」，iPhone 會顯示 Safari 操作步驟）；長按圖示有「記一筆」捷徑；記帳收據可直接開相機拍照
- **活動報名與報到**：活動專案的「報名與報到」分頁可設定票種（價格、名額）、截止時間與介紹，開放後產生公開報名頁 `#/e/代稱`；付費票經綠界付款，成功後自動記一筆報名費收入；報名者拿到 QR Code 票券 `#/r/…`；工作人員用手機掃碼報到，或在名單上按「報到」；名單可搜尋、篩選、匯出 CSV
- **Discord 通知**（管理員在「通知設定」開啟）：待辦被指派、新行程、新活動專案、成員代墊、夜城還款即時發到 Discord 頻道並 @ 相關成員；每天固定時間送出逾期／今明到期待辦與行程提醒；可傳送測試訊息、查看最近送出結果
- **總覽**：依時段問候、我的待辦／逾期／未來 7 天活動／本月結餘數據卡；可直接勾選完成待辦（可復原）
- **待辦**：三欄看板，拖曳換欄或排序；優先度（無／低／中／高）、截止日提醒（逾期、今天、3 天內）；點卡片開側邊面板編輯；搜尋、依負責人與優先度篩選；每欄快速新增，鍵盤 N 新增
- **行事曆**：月／週／列表三種檢視；跨日活動彩色橫條、11 種顏色；週檢視有時間格與目前時間線；可顯示待辦截止日；月檢視拖曳選多天新增；鍵盤 T／←→／M W L
- **記帳**：月份切換、活動篩選、搜尋；近 6 個月收支圖與支出類別圖；活動收支卡片；點任一筆編輯；付款方式；匯出 CSV
- **收據圖片**：每筆收支可附多張照片，上傳前自動壓縮；點擊、拖曳或貼上皆可
- **資產帳戶**：夜城的銀行、現金、電子支付帳戶，自動計算各帳戶餘額與總資產；帳戶間轉帳；資金異動明細
- **代墊與還款**：成員自己先付的錢記為「代墊」，不扣夜城帳戶；依成員列出待還金額，管理員勾選項目後一鍵登記「夜城帳戶 → 成員」轉帳還款，可撤銷
- **即時同步**：其他夥伴的新增或修改會自動出現在畫面上

## 權限
- 待審核的帳號看不到任何資料。
- 記帳：夥伴只能刪改自己登記的紀錄，管理員可以刪改全部。
- 報名：任何人都能看公開報名頁並報名；名單（含個資）只有夥伴看得到；標記退款只有管理員能做。
- 活動專案：夥伴可新增與編輯，只有管理員能刪除（刪除後底下的待辦、行程、收支保留）。
- 資產帳戶、還款、帳戶轉帳：所有夥伴都看得到，只有管理員能新增或修改。
- **第一個登入的人自動成為管理員**，所以請 KID 先登入。
- 之後登入的人是「待審核」，由管理員在「成員管理」頁開通為「夥伴」或「管理員」。

## 本機開發
```bash
cp .env.example .env.local   # 填入 Supabase 的 URL 與 anon key
npm install
npm run dev
```
