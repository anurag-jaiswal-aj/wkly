import { test, expect } from '@playwright/test'
import path from 'path'
import fs from 'fs'
import { setupHermeticNetwork } from './utils'

const SCREENSHOTS_DIR = path.join(process.cwd(), 'tests', 'e2e', 'artifacts', 'visual-review')
if (!fs.existsSync(SCREENSHOTS_DIR)) {
  fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true })
}

const VIEWPORTS = [
  { name: '1-desktop-1440x900', width: 1440, height: 900 },
  { name: '2-laptop-1280x800', width: 1280, height: 800 },
  { name: '3-desktop-1024x768', width: 1024, height: 768 },
  { name: '4-tablet-960x800', width: 960, height: 800 },
  { name: '5-tablet-768x1024', width: 768, height: 1024 },
  { name: '6-mobile-390x844', width: 390, height: 844 },
]

test.describe('Mandatory Multi-Viewport Visual Verification & Screenshot Suite', () => {
  test.beforeEach(async ({ page }) => {
    await setupHermeticNetwork(page)
  })
  for (const vp of VIEWPORTS) {
    test(`Visual audit at ${vp.name}`, async ({ page }) => {
      test.setTimeout(90_000)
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

      // Responsive preview verification (Approach A)
      const mobileTabBar = previewSection.locator('nav[aria-label="Select preview day"]')
      const visibleCols = previewSection.locator('[data-testid="preview-grid"] > div:visible')

      if (vp.width >= 1024) {
        // Desktop breakpoint (>= 1024px): 7 columns visible, tab bar hidden
        await expect(mobileTabBar).not.toBeVisible()
        expect(await visibleCols.count()).toBe(7)
      } else {
        // Tablet/mobile (< 1024px): tab bar visible with 7 tabs, exactly 1 column visible
        await expect(mobileTabBar).toBeVisible()
        const dayPills = mobileTabBar.locator('button')
        expect(await dayPills.count()).toBe(7)
        expect(await visibleCols.count()).toBe(1)

        // Verify touch targets on mobile tab bar buttons are >= 44px height
        const firstPillBox = await dayPills.first().boundingBox()
        expect(firstPillBox).not.toBeNull()
        expect(firstPillBox!.height).toBeGreaterThanOrEqual(44)
      }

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

      // Workflow step numerals contrast check (text-landing-text-secondary: rgb(75, 85, 99))
      const stepNumeral = workflowSteps.first().locator('.font-landing-mono.text-landing-text-secondary').first()
      await expect(stepNumeral).toBeVisible()
      const stepNumeralColor = await stepNumeral.evaluate(el => window.getComputedStyle(el).color)
      expect(stepNumeralColor).toBe('rgb(75, 85, 99)')

      // Ensure Closing CTA section is visible and rendered (VIS-01 fix verification)
      const ctaSection = page.locator('main section').last()
      await expect(ctaSection).toBeVisible()
      const ctaBox = await ctaSection.boundingBox()
      expect(ctaBox).not.toBeNull()
      expect(ctaBox!.height).toBeGreaterThan(100)

      // Verify preview checkbox has adequate touch target (>= 40px)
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
        path: path.join(SCREENSHOTS_DIR, `${vp.name}-preview-light.png`),
      })

      // Switch to Dark Mode
      const themeToggle = page.locator('header button[aria-label*="mode"]')
      await themeToggle.click()
      await page.waitForTimeout(100)

      // Dark mode contrast checks
      await expect.poll(async () => {
        return stepNumeral.evaluate(el => window.getComputedStyle(el).color)
      }).toBe('rgb(156, 163, 175)')

      // Capture Dark Mode Full Page Screenshot
      await page.screenshot({
        path: path.join(SCREENSHOTS_DIR, `${vp.name}-dark.png`),
        fullPage: true,
      })

      // Capture Dark Mode Preview Section
      await previewEl.screenshot({
        path: path.join(SCREENSHOTS_DIR, `${vp.name}-preview-dark.png`),
      })

      expect(consoleErrors).toHaveLength(0)
    })
  }

  test('Skip link transitions cleanly between hidden and focused states', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('/')

    const skipLink = page.locator('a.skip-link')
    await expect(skipLink).toBeAttached()

    // Before keyboard focus: skip link is visually offscreen / clipped
    const isUnfocusedHidden = await skipLink.evaluate((el) => {
      const rect = el.getBoundingClientRect()
      const style = window.getComputedStyle(el)
      return rect.width <= 1 || rect.height <= 1 || style.clip !== 'auto' || rect.top < 0
    })
    expect(isUnfocusedHidden).toBe(true)

    // Press Tab to focus skip link
    await page.keyboard.press('Tab')
    await expect(skipLink).toBeFocused()

    // After keyboard focus: element is positioned at top, fully rendered with clear box
    const focusedMetrics = await skipLink.evaluate((el) => {
      const rect = el.getBoundingClientRect()
      const style = window.getComputedStyle(el)
      return {
        width: rect.width,
        height: rect.height,
        top: rect.top,
        zIndex: parseInt(style.zIndex, 10) || 0,
        outlineStyle: style.outlineStyle,
      }
    })
    expect(focusedMetrics.width).toBeGreaterThan(50)
    expect(focusedMetrics.height).toBeGreaterThan(20)
    expect(focusedMetrics.top).toBeGreaterThanOrEqual(0)
    expect(focusedMetrics.zIndex).toBeGreaterThanOrEqual(50)
  })

  test('Inline add-task form has accessible label and responsive controls', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('/')

    // Locate the first + Add task button in preview
    const addButton = page.locator('#preview button:has-text("+ Add task")').first()
    await expect(addButton).toBeVisible()
    await addButton.click()

    // Verify input opens with aria-label="New task title"
    const input = page.locator('#preview input[aria-label="New task title"]')
    await expect(input).toBeVisible()
    await expect(input).toBeFocused()
    await expect(input).toHaveAttribute('placeholder', 'Task title...')

    // Verify shortcut hint "Enter ↵" has accessible contrast (text-landing-text-secondary)
    const enterHint = page.locator('#preview span:has-text("Enter ↵")')
    await expect(enterHint).toBeVisible()
    const hintColor = await enterHint.evaluate(el => window.getComputedStyle(el).color)
    expect(hintColor).toBe('rgb(75, 85, 99)')

    // Click Cancel to restore state
    const cancelButton = page.locator('#preview button:has-text("Cancel")')
    await cancelButton.click()
    await expect(input).not.toBeVisible()
    await expect(addButton).toBeVisible()
  })

  test('Completed tasks display accessible secondary text contrast', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('/')

    // Completed task title should have line-through and text-landing-text-secondary
    const completedTask = page.locator('#preview p.line-through').first()
    await expect(completedTask).toBeVisible()

    // Light mode text color: rgb(75, 85, 99)
    const lightColor = await completedTask.evaluate(el => window.getComputedStyle(el).color)
    expect(lightColor).toBe('rgb(75, 85, 99)')

    // Switch to dark mode
    const themeToggle = page.locator('header button[aria-label*="mode"]')
    await themeToggle.click()
    await page.waitForTimeout(100)

    // Dark mode text color: rgb(156, 163, 175)
    const darkColor = await completedTask.evaluate(el => window.getComputedStyle(el).color)
    expect(darkColor).toBe('rgb(156, 163, 175)')
  })
})
