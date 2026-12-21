# NightCastle_StrongTools_20261221
夜城超強工具平台 2026.12.21

夜城夥伴內部使用的工具平台：Discord 登入、後台、待辦、行事曆、記帳，之後加入活動報名與金流。

- 前端：React + TypeScript（Vite），部署在 GitHub Pages
- 後端：Supabase（登入、資料庫、權限）
- 網址：https://kid421.github.io/NightCastle_StrongTools_20261221/

## 第一次設定

### 1. Supabase 資料庫
到 Supabase 專案的 **SQL Editor**，依序貼上 `supabase/migrations/` 裡的 SQL 檔並執行。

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

## 權限
- **第一個登入的人自動成為管理員**，所以請 KID 先登入。
- 之後登入的人是「待審核」，由管理員在「成員管理」頁開通為「夥伴」或「管理員」。

## 本機開發
```bash
cp .env.example .env.local   # 填入 Supabase 的 URL 與 anon key
npm install
npm run dev
```
