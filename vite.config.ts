import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  const pages = mode === 'pages'
  return {
    plugins: [react()],
    base: './',
    publicDir: pages ? false : 'public',
    build: { rollupOptions: { input: pages ? ['index.html'] : ['index.html', 'review.html'] } },
    server: { fs: { deny: ['**/.env', '**/.env.*', '**/*.{crt,pem,xls,xlsx}', '**/data/**', '**/.git/**'] } },
  }
})
