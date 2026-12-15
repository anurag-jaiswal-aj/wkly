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
    await page.emulateMedia({ reducedMotion: 'reduce' })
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

      // Responsive preview verification
      const mobileStrip = previewSection.locator('div.lg\\:hidden div.grid.grid-cols-7')
      const desktopGrid = previewSection.locator('div.lg\\:grid.lg\\:grid-cols-7')
      const desktopCols = desktopGrid.locator('> div')

      if (vp.width >= 1024) {
        // Desktop breakpoint (>= 1024px): 7-column grid visible, mobile strip hidden
        await expect(mobileStrip).not.toBeVisible()
        await expect(desktopGrid).toBeVisible()
        expect(await desktopCols.count()).toBe(7)
      } else {
        // Tablet/mobile (< 1024px): 7-day mobile selector strip visible and desktop grid hidden
        await expect(mobileStrip).toBeVisible()
        await expect(desktopGrid).not.toBeVisible()
        const dayPills = mobileStrip.locator('button')
        expect(await dayPills.count()).toBe(7)

        // Verify touch targets on mobile day selector buttons are >= 44px height
        const firstPillBox = await dayPills.first().boundingBox()
        expect(firstPillBox).not.toBeNull()
        expect(firstPillBox!.height).toBeGreaterThanOrEqual(44)
      }

      // Ensure Bento features section is visible and rendered
      const featuresSection = page.locator('#features')
      await expect(featuresSection).toBeVisible()
      const featuresBox = await featuresSection.boundingBox()
      expect(featuresBox).not.toBeNull()
      expect(featuresBox!.height).toBeGreaterThan(200)

      // Verify that all 5 Bento cards are rendered and visible (not opacity: 0)
      const bentoCards = featuresSection.locator('> div > div.grid > div')
      expect(await bentoCards.count()).toBe(5)
      for (let i = 0; i < 5; i++) {
        const card = bentoCards.nth(i)
        await expect(card).toBeVisible()
        const cardBox = await card.boundingBox()
        expect(cardBox).not.toBeNull()
        expect(cardBox!.height).toBeGreaterThan(50)
      }

      // Ensure Workflow section is visible and rendered
      const workflowSection = page.locator('#workflow')
      await expect(workflowSection).toBeVisible()
      const workflowBox = await workflowSection.boundingBox()
      expect(workflowBox).not.toBeNull()
      expect(workflowBox!.height).toBeGreaterThan(150)

      const workflowSteps = workflowSection.locator('> div > div.grid > div')
      expect(await workflowSteps.count()).toBe(3)
      for (let i = 0; i < 3; i++) {
        const step = workflowSteps.nth(i)
        await expect(step).toBeVisible()
        const stepBox = await step.boundingBox()
        expect(stepBox).not.toBeNull()
        expect(stepBox!.height).toBeGreaterThan(50)
      }

      // Workflow step numerals contrast check (text-landing-text-primary: rgb(17, 24, 39) light)
      const stepNumeral = workflowSteps.first().locator('.font-landing-mono.text-landing-text-primary').first()
      await expect(stepNumeral).toBeVisible()
      const stepNumeralColor = await stepNumeral.evaluate(el => window.getComputedStyle(el).color)
      expect(stepNumeralColor).toBe('rgb(17, 24, 39)')

      // Ensure Closing CTA section in footer is visible and rendered
      const ctaSection = page.locator('footer#footer')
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

      // Verify interactive preview disclosure is present
      await expect(previewSection).toContainText('Interactive preview')

      // Verify weekday/meta label contrast in light mode (--landing-text-tertiary: #4B5563)
      const dayNameEl = vp.width >= 1024
        ? desktopGrid.locator('span.font-landing-mono.uppercase:visible').first()
        : previewSection.locator('div.lg\\:hidden span.font-landing-mono.text-landing-text-tertiary').first()
      await expect(dayNameEl).toBeVisible()
      const dayColor = await dayNameEl.evaluate((node) => window.getComputedStyle(node).color)
      expect(dayColor).toBe('rgb(75, 85, 99)')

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

      // Dark mode contrast checks (text-landing-text-primary: rgb(249, 250, 251) dark)
      await expect.poll(async () => {
        return stepNumeral.evaluate(el => window.getComputedStyle(el).color)
      }).toBe('rgb(249, 250, 251)')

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
    expect(focusedMetrics.height).toBeGreaterThanOrEqual(20)
    expect(focusedMetrics.top).toBeGreaterThanOrEqual(0)
    expect(focusedMetrics.zIndex).toBeGreaterThanOrEqual(50)
  })

  test('Inline add-task form has accessible label and responsive controls', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('/')

    const desktopGrid = page.locator('#preview div.lg\\:grid.lg\\:grid-cols-7')
    // Locate the first + Add task button in desktop preview
    const addButton = desktopGrid.locator('button:has-text("+ Add task")').first()
    await expect(addButton).toBeVisible()
    await addButton.click()

    // Verify input opens with aria-label="New task title"
    const input = desktopGrid.locator('input[aria-label="New task title"]')
    await expect(input).toBeVisible()
    await expect(input).toBeFocused()
    await expect(input).toHaveAttribute('placeholder', 'Task title...')

    // Verify form actions render cleanly and Cancel restores initial button
    const addSubmit = desktopGrid.locator('button[type="submit"]:has-text("Add")')
    await expect(addSubmit).toBeVisible()

    // Click Cancel to restore state
    const cancelButton = desktopGrid.locator('button:has-text("Cancel")')
    await expect(cancelButton).toBeVisible()
    await cancelButton.click()
    await expect(input).not.toBeVisible()
    await expect(addButton).toBeVisible()
  })

  test('Completed tasks display accessible tertiary text contrast', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('/')

    // Completed task title should have line-through and text-landing-text-tertiary
    const completedTask = page.locator('#preview div.lg\\:grid.lg\\:grid-cols-7 p.line-through').first()
    await expect(completedTask).toBeVisible()

    // Light mode text color: rgb(75, 85, 99) (#4B5563)
    const lightColor = await completedTask.evaluate(el => window.getComputedStyle(el).color)
    expect(lightColor).toBe('rgb(75, 85, 99)')

    // Switch to dark mode
    const themeToggle = page.locator('header button[aria-label*="mode"]')
    await themeToggle.click()
    await page.waitForTimeout(100)

    // Dark mode text color: rgb(139, 146, 158) (#8B929E)
    const darkColor = await completedTask.evaluate(el => window.getComputedStyle(el).color)
    expect(darkColor).toBe('rgb(139, 146, 158)')
  })
})
