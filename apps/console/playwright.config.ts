import { defineConfig, devices } from '@playwright/test'

const API = 'http://127.0.0.1:4110'

/** Needs a build of both apps first, with NEXT_PUBLIC_DEV_SIGN_IN=1. The database is a throwaway one. */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  workers: 4,
  // Installed Chrome, so no separate browser download is needed.
  use: { baseURL: 'http://127.0.0.1:3230', channel: 'chrome' },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
    { name: 'phone', use: { ...devices['Pixel 7'], viewport: { width: 375, height: 760 } } },
  ],
  webServer: [
    {
      command: 'pnpm --filter @easybook/api e2e-server',
      env: { E2E_PORT: '4110', E2E_WORKER: '1' },
      url: `${API}/api/health`,
      timeout: 60_000,
    },
    {
      command: 'pnpm exec next start --port 3230',
      env: { API_URL: API, WEB_URL: 'http://127.0.0.1:3231' },
      url: 'http://127.0.0.1:3230/icon.svg',
      timeout: 60_000,
    },
    {
      // The website, to see what guests see.
      command: 'pnpm --filter @easybook/web exec next start --port 3231',
      env: { API_URL: API },
      url: 'http://127.0.0.1:3231/icon.svg',
      timeout: 60_000,
    },
  ],
})
