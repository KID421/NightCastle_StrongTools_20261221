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
