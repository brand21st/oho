import { defineConfig, devices } from '@playwright/test'

const API = 'http://127.0.0.1:4100'
const web = (port: number, apiUrl: string) => ({
  command: `pnpm exec next start --port ${port}`,
  env: { API_URL: apiUrl },
  url: `http://127.0.0.1:${port}/icon.svg`,
  timeout: 60_000,
})

/** Needs `next build` first. The API runs on a throwaway database with demo stays. */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  workers: 4,
  // Installed Chrome, so no separate browser download is needed.
  use: { baseURL: 'http://127.0.0.1:3100', channel: 'chrome' },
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
      url: `${API}/api/health`,
      timeout: 60_000,
    },
    web(3100, API),
    web(3101, 'http://127.0.0.1:4199'), // a website whose API is down
    { command: 'node e2e/no-similar-api.mjs', url: 'http://127.0.0.1:4198/api/health' },
    web(3102, 'http://127.0.0.1:4198'), // a website whose API cannot give similar stays
  ],
})
