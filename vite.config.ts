import { execSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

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

// 線上目前的版本，開著舊版的手機用它判斷要不要提醒更新
function versionFile(): Plugin {
  return {
    name: 'version-file',
    apply: 'build',
    generateBundle() {
      const { title } = JSON.parse(readFileSync(new URL(`./src/changelog/${version}.json`, import.meta.url), 'utf8'))
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version, title }) })
    },
  }
}

// 使用相對路徑，部署在 GitHub Pages 子路徑下也能正常載入
export default defineConfig({
  base: './',
  plugins: [react(), versionFile()],
  define: {
    __APP_VERSION__: JSON.stringify(version),
    __APP_COMMIT__: JSON.stringify(commit()),
    __APP_BUILT_AT__: JSON.stringify(new Date().toISOString()),
  },
})
