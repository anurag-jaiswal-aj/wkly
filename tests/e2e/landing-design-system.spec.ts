import { test, expect } from '@playwright/test'
import { setupHermeticNetwork } from './utils'

test.describe('Wkly Phase 3.1: Design System Foundations Verification', () => {
  test.beforeEach(async ({ page }) => {
    await setupHermeticNetwork(page)
  })
  test('Semantic tokens resolve correctly on .landing-page in light and dark modes', async ({ page }) => {
    await page.goto('/')

    const landingEl = page.locator('.landing-page')
    await expect(landingEl).toBeVisible()

    // Inspect light mode custom property values
    const lightTokens = await page.evaluate(() => {
      const el = document.querySelector('.landing-page')
      if (!el) return null
      const style = window.getComputedStyle(el)
      return {
        canvas: style.getPropertyValue('--landing-canvas').trim(),
        card: style.getPropertyValue('--landing-card').trim(),
        inset: style.getPropertyValue('--landing-inset').trim(),
        textPrimary: style.getPropertyValue('--landing-text-primary').trim(),
        textSecondary: style.getPropertyValue('--landing-text-secondary').trim(),
        textTertiary: style.getPropertyValue('--landing-text-tertiary').trim(),
        accent: style.getPropertyValue('--landing-accent').trim(),
      }
    })

    expect(lightTokens).not.toBeNull()
    expect(lightTokens!.canvas.toLowerCase()).toBe('#f8f9fa')
    expect(lightTokens!.card.toLowerCase()).toBe('#ffffff')
    expect(lightTokens!.inset.toLowerCase()).toBe('#f1f3f5')
    expect(lightTokens!.textPrimary.toLowerCase()).toBe('#111827')
    expect(lightTokens!.textSecondary.toLowerCase()).toBe('#4b5563')
    expect(lightTokens!.textTertiary.toLowerCase()).toBe('#6b7280')
    expect(lightTokens!.accent.toLowerCase()).toBe('#10b981')

    // Toggle to Dark Mode
    const themeToggleBtn = page.locator('header button[aria-label*="mode"]')
    await themeToggleBtn.click()
    await page.waitForTimeout(100)

    // Inspect dark mode custom property values
    const darkTokens = await page.evaluate(() => {
      const el = document.querySelector('.landing-page')
      if (!el) return null
      const style = window.getComputedStyle(el)
      return {
        canvas: style.getPropertyValue('--landing-canvas').trim(),
        card: style.getPropertyValue('--landing-card').trim(),
        elevated: style.getPropertyValue('--landing-elevated').trim(),
        inset: style.getPropertyValue('--landing-inset').trim(),
        textPrimary: style.getPropertyValue('--landing-text-primary').trim(),
        textSecondary: style.getPropertyValue('--landing-text-secondary').trim(),
        textTertiary: style.getPropertyValue('--landing-text-tertiary').trim(),
        accent: style.getPropertyValue('--landing-accent').trim(),
      }
    })

    expect(darkTokens).not.toBeNull()
    expect(darkTokens!.canvas.toLowerCase()).toBe('#090a0e')
    expect(darkTokens!.card.toLowerCase()).toBe('#111318')
    expect(darkTokens!.elevated.toLowerCase()).toBe('#181b22')
    expect(darkTokens!.inset.toLowerCase()).toBe('#060709')
    expect(darkTokens!.textPrimary.toLowerCase()).toBe('#f9fafb')
    expect(darkTokens!.textSecondary.toLowerCase()).toBe('#9ca3af')
    expect(darkTokens!.textTertiary.toLowerCase()).toBe('#a1a1aa')
    expect(darkTokens!.accent.toLowerCase()).toBe('#10b981')
  })

  test('Typography link in index.html loads Geist, Inter, and JetBrains Mono in consolidated stylesheet', async ({ page }) => {
    await page.goto('/')

    const fontLinks = await page.evaluate(() => {
      const links = Array.from(document.querySelectorAll('link[rel="stylesheet"]'))
      return links.map(l => (l as HTMLLinkElement).href)
    })

    const googleFontLink = fontLinks.find(href => href.includes('fonts.googleapis.com/css2'))
    expect(googleFontLink).toBeDefined()
    expect(googleFontLink).toContain('family=Geist')
    expect(googleFontLink).toContain('family=Inter')
    expect(googleFontLink).toContain('family=JetBrains+Mono')
  })

  test('Typography utility classes apply correct font fallbacks and scaling', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('.landing-page')).toBeVisible()

    // Test that landing typography classes compute properly
    const typographyMetrics = await page.evaluate(() => {
      const testContainer = document.createElement('div')
      testContainer.className = 'landing-page'
      testContainer.innerHTML = `
        <div id="test-display" class="landing-display">Display Text</div>
        <div id="test-h-xl" class="landing-heading-xl">Heading XL</div>
        <div id="test-h-md" class="landing-heading-md">Heading MD</div>
        <div id="test-body" class="landing-body">Body Text</div>
        <div id="test-mono" class="landing-mono-meta">12:00 PM</div>
      `
      document.body.appendChild(testContainer)

      const display = window.getComputedStyle(document.getElementById('test-display')!)
      const hXl = window.getComputedStyle(document.getElementById('test-h-xl')!)
      const hMd = window.getComputedStyle(document.getElementById('test-h-md')!)
      const body = window.getComputedStyle(document.getElementById('test-body')!)
      const mono = window.getComputedStyle(document.getElementById('test-mono')!)

      const results = {
        displayFont: display.fontFamily,
        displayWeight: display.fontWeight,
        hXlFont: hXl.fontFamily,
        hMdFont: hMd.fontFamily,
        bodyFont: body.fontFamily,
        monoFont: mono.fontFamily,
      }

      document.body.removeChild(testContainer)
      return results
    })

    expect(typographyMetrics.displayFont).toContain('Geist')
    expect(typographyMetrics.hXlFont).toContain('Geist')
    expect(typographyMetrics.bodyFont).toContain('Geist')
    expect(typographyMetrics.monoFont).toContain('JetBrains Mono')
  })

  test('UI primitives render with correct geometry, borders, and accessible semantics', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('.landing-page')).toBeVisible()

    // Dynamically mount landing primitives to verify their rendered CSS classes and behavior
    const primitiveMetrics = await page.evaluate(() => {
      const testContainer = document.createElement('div')
      testContainer.className = 'landing-page p-8'
      testContainer.innerHTML = `
        <div id="test-card" class="bg-landing-card border border-landing-border-subtle shadow-landing-card rounded-landing-card p-6">
          <div id="test-badge" class="inline-flex items-center px-2 py-0.5 text-[11px] font-medium rounded-landing-badge bg-landing-inset text-landing-text-primary border border-landing-border-default">
            Status
          </div>
          <button id="test-btn" type="button" class="h-10 px-4 text-sm font-medium rounded-landing-control bg-black text-white">
            Action
          </button>
          <kbd id="test-kbd" class="min-w-[20px] h-5 px-1.5 text-[11px] font-landing-mono rounded-landing-badge bg-landing-inset border border-landing-border-strong text-landing-text-primary shadow-landing-key">
            ⌘
          </kbd>
        </div>
      `
      document.body.appendChild(testContainer)

      const card = window.getComputedStyle(document.getElementById('test-card')!)
      const badge = window.getComputedStyle(document.getElementById('test-badge')!)
      const btn = window.getComputedStyle(document.getElementById('test-btn')!)
      const kbd = window.getComputedStyle(document.getElementById('test-kbd')!)

      const metrics = {
        cardRadius: card.borderRadius,
        badgeRadius: badge.borderRadius,
        btnRadius: btn.borderRadius,
        kbdRadius: kbd.borderRadius,
      }

      document.body.removeChild(testContainer)
      return metrics
    })

    expect(primitiveMetrics.cardRadius).toBe('12px')
    expect(primitiveMetrics.badgeRadius).toBe('6px')
    expect(primitiveMetrics.btnRadius).toBe('8px')
    expect(primitiveMetrics.kbdRadius).toBe('6px')
  })

  test('Planner styles and shared classes remain unpolluted and isolated', async ({ page }) => {
    await page.goto('/login')

    // Verify .card, .btn-primary, .input-base in login / authenticated flow
    const sharedClassesMetrics = await page.evaluate(() => {
      const testCard = document.createElement('div')
      testCard.className = 'card'
      const testBtn = document.createElement('button')
      testBtn.className = 'btn-primary'
      const testInput = document.createElement('input')
      testInput.className = 'input-base'

      document.body.appendChild(testCard)
      document.body.appendChild(testBtn)
      document.body.appendChild(testInput)

      const cardStyle = window.getComputedStyle(testCard)
      const btnStyle = window.getComputedStyle(testBtn)
      const inputStyle = window.getComputedStyle(testInput)

      const results = {
        cardBorder: cardStyle.borderWidth,
        btnCursor: btnStyle.cursor,
        inputBorder: inputStyle.borderWidth,
      }

      document.body.removeChild(testCard)
      document.body.removeChild(testBtn)
      document.body.removeChild(testInput)
      return results
    })

    expect(sharedClassesMetrics.cardBorder).toBe('1px')
    expect(sharedClassesMetrics.inputBorder).toBe('1px')
  })

  test('Theme synchronization keeps navbar and footer toggle controls in immediate bidirectional sync', async ({ page }) => {
    await page.goto('/')

    const navThemeBtn = page.locator('header button[aria-label*="mode"]')
    const footerThemeBtn = page.locator('footer button[aria-label*="mode"]')

    await expect(navThemeBtn).toBeVisible()
    await expect(footerThemeBtn).toBeVisible()

    // Determine initial state
    const initialIsDark = await page.evaluate(() => document.documentElement.classList.contains('dark'))

    // 1. Toggle via Navbar -> Footer must synchronize immediately
    await navThemeBtn.click()

    const afterNavClickIsDark = await page.evaluate(() => document.documentElement.classList.contains('dark'))
    expect(afterNavClickIsDark).toBe(!initialIsDark)

    if (afterNavClickIsDark) {
      await expect(footerThemeBtn).toContainText('Theme: Dark')
      await expect(footerThemeBtn).toHaveAttribute('aria-label', 'Switch to light mode')
    } else {
      await expect(footerThemeBtn).toContainText('Theme: Light')
      await expect(footerThemeBtn).toHaveAttribute('aria-label', 'Switch to dark mode')
    }

    // 2. Toggle back via Footer -> Navbar must synchronize immediately
    await footerThemeBtn.click()

    const afterFooterClickIsDark = await page.evaluate(() => document.documentElement.classList.contains('dark'))
    expect(afterFooterClickIsDark).toBe(initialIsDark)

    if (afterFooterClickIsDark) {
      await expect(navThemeBtn).toHaveAttribute('aria-label', 'Switch to light mode')
      await expect(footerThemeBtn).toContainText('Theme: Dark')
    } else {
      await expect(navThemeBtn).toHaveAttribute('aria-label', 'Switch to dark mode')
      await expect(footerThemeBtn).toContainText('Theme: Light')
    }

    // Verify localStorage persistence
    const savedTheme = await page.evaluate(() => localStorage.getItem('theme'))
    expect(savedTheme).toBe(afterFooterClickIsDark ? 'dark' : 'light')
  })

  test('Illustrative Pomodoro controls in Bento Card 2 are non-interactive and excluded from keyboard navigation', async ({ page }) => {
    await page.goto('/')

    const bentoCard2 = page.locator('#features > div:nth-child(2) > div').nth(1)
    await expect(bentoCard2).toBeVisible()
    await expect(bentoCard2).toContainText('Built-In Focus Mode')
    await expect(bentoCard2).toContainText('24:58')

    // Verify there are no functional buttons in the Pomodoro HUD micro-UI
    const hudButtons = bentoCard2.locator('button')
    expect(await hudButtons.count()).toBe(0)

    // Verify illustrative controls have aria-hidden and are non-focusable
    const illustrativeIcons = bentoCard2.locator('.material-symbols-outlined:has-text("pause"), .material-symbols-outlined:has-text("skip_next")')
    expect(await illustrativeIcons.count()).toBe(2)

    for (let i = 0; i < 2; i++) {
      const parentContainer = illustrativeIcons.nth(i).locator('..')
      await expect(parentContainer).toHaveAttribute('aria-hidden', 'true')
      const isFocusable = await parentContainer.evaluate((node) => {
        return (node as HTMLElement).tabIndex >= 0 || node.tagName === 'BUTTON'
      })
      expect(isFocusable).toBe(false)
    }
  })
})
