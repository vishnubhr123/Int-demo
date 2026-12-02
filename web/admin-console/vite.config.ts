import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const api = process.env.API_URL ?? 'http://localhost:5229'

export default defineConfig({
  plugins: [react()],
  build: { outDir: '../../src/Engine.Api/wwwroot', emptyOutDir: true },
  server: {
    port: 5173,
    proxy: { '/api': api, '/ingest': api, '/health': api },
  },
})
