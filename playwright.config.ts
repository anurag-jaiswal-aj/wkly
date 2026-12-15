import { defineConfig } from '@playwright/test'

function resolveServerTarget() {
  const explicitBaseURL = process.env.PLAYWRIGHT_BASE_URL?.trim()
  const rawPort = process.env.PLAYWRIGHT_PORT?.trim()

  let parsedBasePort: number | undefined
  if (explicitBaseURL) {
    let parsed: URL
    try {
      parsed = new URL(explicitBaseURL)
    } catch {
      throw new Error(`Invalid PLAYWRIGHT_BASE_URL: "${explicitBaseURL}"`)
    }
    if (parsed.port) {
      parsedBasePort = Number(parsed.port)
    } else if (parsed.protocol === 'https:') {
      parsedBasePort = 443
    } else if (parsed.protocol === 'http:') {
      parsedBasePort = 80
    }
  }

  let explicitPort: number | undefined
  if (rawPort) {
    const n = Number(rawPort)
    if (!Number.isInteger(n) || n <= 0 || n > 65535) {
      throw new Error(`Invalid PLAYWRIGHT_PORT: "${rawPort}" (must be a positive integer 1-65535)`)
    }
    explicitPort = n
  }

  if (explicitPort !== undefined && parsedBasePort !== undefined && explicitPort !== parsedBasePort) {
    throw new Error(
      `Conflicting PLAYWRIGHT_PORT (${explicitPort}) and PLAYWRIGHT_BASE_URL port (${parsedBasePort})`,
    )
  }

  const port = explicitPort ?? parsedBasePort ?? 5175
  const baseURL = explicitBaseURL || `http://localhost:${port}`
  return { port, baseURL }
}

const { port: PORT, baseURL } = resolveServerTarget()
const serverMode = process.env.E2E_SERVER_MODE?.trim().toLowerCase()
const isPreviewServer =
  serverMode === 'preview' ? true : serverMode === 'dev' ? false : Boolean(process.env.CI)

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 45_000,
  expect: { timeout: 10000 },
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI
    ? [
        ['list'],
        ['github'],
        ['html', { open: 'never' }],
        ['json', { outputFile: 'test-results/results.json' }],
      ]
    : [
        ['list'],
        ['html', { open: 'never' }],
        ['json', { outputFile: 'test-results/results.json' }],
      ],
  use: {
    baseURL,
    headless: true,
    viewport: { width: 1280, height: 720 },
    ignoreHTTPSErrors: true,
    serviceWorkers: 'block',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
  ],
  webServer: {
    command: isPreviewServer
      ? `npm run preview -- --port ${PORT} --strictPort`
      : `npm run dev -- --port ${PORT} --strictPort`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 120_000,
  },
})
