import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// 使用相對路徑，部署在 GitHub Pages 子路徑下也能正常載入
export default defineConfig({
  base: './',
  plugins: [react()],
})
