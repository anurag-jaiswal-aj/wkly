import { test, expect } from '@playwright/test'
import path from 'path'
import fs from 'fs'

const SCREENSHOTS_DIR = path.join(process.cwd(), 'tests', 'e2e', 'artifacts', 'visual-review')
if (!fs.existsSync(SCREENSHOTS_DIR)) {
  fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true })
}

const VIEWPORTS = [
  { name: '1-desktop-1440x900', width: 1440, height: 900 },
  { name: '2-laptop-1280x800', width: 1280, height: 800 },
  { name: '3-tablet-768x1024', width: 768, height: 1024 },
  { name: '4-mobile-390x844', width: 390, height: 844 },
  { name: '5-small-mobile-375x667', width: 375, height: 667 },
]

test.describe('Mandatory Multi-Viewport Visual Verification & Screenshot Suite', () => {
  for (const vp of VIEWPORTS) {
    test(`Visual audit at ${vp.name}`, async ({ page }) => {
      const consoleErrors: string[] = []
      page.on('console', msg => {
        if (msg.type() === 'error') consoleErrors.push(msg.text())
      })

      await page.setViewportSize({ width: vp.width, height: vp.height })
      await page.goto('/')

      // Ensure primary elements are rendered and have non-zero dimensions without manual scroll
      const h1 = page.locator('h1')
      await expect(h1).toBeVisible()
      const h1Box = await h1.boundingBox()
      expect(h1Box).not.toBeNull()
      expect(h1Box!.height).toBeGreaterThan(0)

      const previewSection = page.locator('#preview')
      await expect(previewSection).toBeVisible()
      const previewBox = await previewSection.boundingBox()
      expect(previewBox).not.toBeNull()
      expect(previewBox!.height).toBeGreaterThan(200)

      // Ensure Bento features section is visible and rendered (VIS-01 fix verification)
      const featuresSection = page.locator('#features')
      await expect(featuresSection).toBeVisible()
      const featuresBox = await featuresSection.boundingBox()
      expect(featuresBox).not.toBeNull()
      expect(featuresBox!.height).toBeGreaterThan(200)

      // Verify that all 5 Bento cards are rendered and visible (not opacity: 0)
      const bentoCards = featuresSection.locator('> div:nth-child(2) > div')
      expect(await bentoCards.count()).toBe(5)
      for (let i = 0; i < 5; i++) {
        const card = bentoCards.nth(i)
        await expect(card).toBeVisible()
        const cardBox = await card.boundingBox()
        expect(cardBox).not.toBeNull()
        expect(cardBox!.height).toBeGreaterThan(50)
      }

      // Ensure Workflow section is visible and rendered (VIS-01 fix verification)
      const workflowSection = page.locator('#workflow')
      await expect(workflowSection).toBeVisible()
      const workflowBox = await workflowSection.boundingBox()
      expect(workflowBox).not.toBeNull()
      expect(workflowBox!.height).toBeGreaterThan(150)

      const workflowSteps = workflowSection.locator('.grid > div')
      expect(await workflowSteps.count()).toBe(3)
      for (let i = 0; i < 3; i++) {
        const step = workflowSteps.nth(i)
        await expect(step).toBeVisible()
        const stepBox = await step.boundingBox()
        expect(stepBox).not.toBeNull()
        expect(stepBox!.height).toBeGreaterThan(50)
      }

      // Ensure Closing CTA section is visible and rendered (VIS-01 fix verification)
      const ctaSection = page.locator('main section').last()
      await expect(ctaSection).toBeVisible()
      const ctaBox = await ctaSection.boundingBox()
      expect(ctaBox).not.toBeNull()
      expect(ctaBox!.height).toBeGreaterThan(100)

      // Verify preview checkbox has adequate touch target (A11Y-01 fix verification)
      const previewCheckbox = page.locator('#preview button[role="checkbox"]:visible').first()
      await expect(previewCheckbox).toBeVisible()
      const cbBox = await previewCheckbox.boundingBox()
      expect(cbBox).not.toBeNull()
      expect(cbBox!.width).toBeGreaterThanOrEqual(40)
      expect(cbBox!.height).toBeGreaterThanOrEqual(40)

      // Verify sample data disclosure is present
      await expect(previewSection).toContainText('illustrative sample data')

      // Verify weekday label contrast meets WCAG AA (>= 4.5:1) in light mode (OBS-01 regression test)
      const dayNameEl = page.locator('#preview div[data-testid="preview-grid"] .font-mono.uppercase:visible').first()
      await expect(dayNameEl).toBeVisible()
      const dayColor = await dayNameEl.evaluate((node) => window.getComputedStyle(node).color)
      expect(dayColor).toBe('rgb(102, 102, 102)')

      // Verify no horizontal overflow
      const dimensions = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }))
      expect(dimensions.scrollWidth).toBeLessThanOrEqual(vp.width)

      // Capture Light Mode Full Page Screenshot
      await page.screenshot({
        path: path.join(SCREENSHOTS_DIR, `${vp.name}-light.png`),
        fullPage: true,
      })

      // Capture Preview Section specifically
      const previewEl = page.locator('#preview')
      await previewEl.screenshot({
        path: path.join(SCREENSHOTS_DIR, `${vp.name}-preview.png`),
      })

      // Switch to Dark Mode
      const themeToggle = page.locator('header button[aria-label*="mode"]')
      await themeToggle.click()
      await page.waitForTimeout(100)

      // Capture Dark Mode Full Page Screenshot
      await page.screenshot({
        path: path.join(SCREENSHOTS_DIR, `${vp.name}-dark.png`),
        fullPage: true,
      })

      expect(consoleErrors).toHaveLength(0)
    })
  }
})
