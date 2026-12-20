import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.ts',
  workers: 1,
  timeout: 30000,
  use: {
    baseURL: 'http://127.0.0.1:4179/DATelier/',
    viewport: { width: 1536, height: 1024 },
    channel: process.env.DATELIER_BROWSER || (process.platform === 'win32' ? 'chrome' : undefined),
    locale: 'ru-RU',
    screenshot: 'only-on-failure',
    actionTimeout: 4500,
  },
  webServer: {
    command: 'npm run preview -- --base /DATelier/ --port 4179 --strictPort --bypass-lock',
    url: 'http://127.0.0.1:4179/DATelier/',
    reuseExistingServer: false,
  },
})
