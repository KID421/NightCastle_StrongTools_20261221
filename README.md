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
- **總覽**：我的待辦、未來兩週行程
- **待辦**：待處理／進行中／已完成三欄，拖曳卡片換欄或排序，可指派、設截止日（逾期標紅）
- **行事曆**：月曆檢視；點日期或拖曳選取多天新增活動，點活動編輯，可選顏色、跨日、全天
- **記帳**：收支登記、依活動／專案篩選與加總、匯出 CSV（Excel 可直接開）

## 權限
- 待審核的帳號看不到任何資料。
- 記帳：夥伴只能刪改自己登記的紀錄，管理員可以刪改全部。
- **第一個登入的人自動成為管理員**，所以請 KID 先登入。
- 之後登入的人是「待審核」，由管理員在「成員管理」頁開通為「夥伴」或「管理員」。

## 本機開發
```bash
cp .env.example .env.local   # 填入 Supabase 的 URL 與 anon key
npm install
npm run dev
```
