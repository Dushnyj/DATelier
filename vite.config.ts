import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    fs: {
      // Vite serves public/ separately; this denies direct filesystem access
      // to the private normalized corpus and any other non-public DAT.
      deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/fixtures/local/**', '**/*.dat'],
    },
  },
  build: { target: 'es2022' },
})
