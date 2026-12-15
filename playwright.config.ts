import { defineConfig } from '@playwright/test'

const explicitBaseURL = process.env.PLAYWRIGHT_BASE_URL
const derivedPort = (() => {
  if (process.env.PLAYWRIGHT_PORT) return Number(process.env.PLAYWRIGHT_PORT)
  if (explicitBaseURL) {
    try {
      const parsedPort = new URL(explicitBaseURL).port
      if (parsedPort) return Number(parsedPort)
    } catch {
      // Fall back to default port
    }
  }
  return 5175
})()
const PORT = Number.isFinite(derivedPort) && derivedPort > 0 ? derivedPort : 5175
const baseURL = explicitBaseURL || `http://localhost:${PORT}`

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 45_000,
  expect: { timeout: 10000 },
  workers: process.env.CI ? 2 : 2,
  use: {
    baseURL,
    headless: true,
    viewport: { width: 1280, height: 720 },
    ignoreHTTPSErrors: true,
    serviceWorkers: 'block',
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } }
  ],
  webServer: {
    command: process.env.CI
      ? `npm run preview -- --port ${PORT} --strictPort`
      : `npm run dev -- --port ${PORT} --strictPort`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 120_000,
  }
})
