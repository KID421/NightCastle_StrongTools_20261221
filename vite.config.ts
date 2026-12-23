import { execSync } from 'node:child_process'
import { cpSync, createReadStream, existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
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

// 白板用的字型（含中文手寫體）跟網站放在一起，不從外部網站載入；用到哪些字才下載那一小塊
const fontSource = fileURLToPath(new URL('./node_modules/@excalidraw/excalidraw/dist/prod/fonts', import.meta.url))
function boardFonts(): Plugin {
  let outDir = 'dist'
  return {
    name: 'board-fonts',
    configResolved(config) {
      outDir = join(config.root, config.build.outDir)
    },
    configureServer(server) {
      server.middlewares.use('/excalidraw/fonts', (req, res, next) => {
        const file = join(fontSource, normalize(decodeURIComponent((req.url ?? '').split('?')[0])))
        if (!file.startsWith(fontSource) || !file.endsWith('.woff2') || !existsSync(file)) return next()
        res.setHeader('Content-Type', 'font/woff2')
        createReadStream(file).pipe(res)
      })
    },
    closeBundle() {
      cpSync(fontSource, join(outDir, 'excalidraw/fonts'), { recursive: true })
    },
  }
}

// 使用相對路徑，部署在 GitHub Pages 子路徑下也能正常載入
export default defineConfig({
  base: './',
  plugins: [react(), versionFile(), boardFonts()],
  define: {
    __APP_VERSION__: JSON.stringify(version),
    __APP_COMMIT__: JSON.stringify(commit()),
    __APP_BUILT_AT__: JSON.stringify(new Date().toISOString()),
  },
})
