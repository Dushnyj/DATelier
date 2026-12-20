import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { existsSync } from 'node:fs'

export default defineConfig({
  base: './',
  plugins: [react()],
  define: { __HAS_ORIGINALS__: JSON.stringify(existsSync('public/originals')) },
  build: { target: 'es2022' },
})
