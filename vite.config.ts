import { execSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// 目前版本＝src/changelog 裡最大的版本號，發新版只要新增一個檔案
const version = readdirSync(new URL('./src/changelog', import.meta.url))
  .filter((f) => f.endsWith('.json'))
  .map((f) => f.replace('.json', ''))
  .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))[0]

function commit() {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA.slice(0, 7)
  try {
    return execSync('git rev-parse --short=7 HEAD').toString().trim()
  } catch {
    return 'dev'
  }
}

// 使用相對路徑，部署在 GitHub Pages 子路徑下也能正常載入
export default defineConfig({
  base: './',
  plugins: [react()],
  define: {
    __APP_VERSION__: JSON.stringify(version),
    __APP_COMMIT__: JSON.stringify(commit()),
    __APP_BUILT_AT__: JSON.stringify(new Date().toISOString()),
  },
})
