import { test, expect } from '@playwright/test'
import { setupHermeticNetwork } from './utils'

test.describe('Phase 2.1 — Core Reliability & Data Integrity Regression', () => {
  test.beforeEach(async ({ page }) => {
    await setupHermeticNetwork(page)
  })
  test('UpdatePassword renders Invalid Link UI on URL query error (PKCE recovery error)', async ({ page }) => {
    // Navigate with standard PKCE query error parameters
    await page.goto('/update-password?error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired')

    // Expect the Invalid Link header to be visible
    await expect(page.getByRole('heading', { name: 'Invalid Link' })).toBeVisible({ timeout: 5000 })

    // Expect the descriptive error message to be displayed
    await expect(page.getByText('Email link is invalid or has expired')).toBeVisible()

    // Expect "Request New Link" action button
    const requestLinkBtn = page.getByRole('link', { name: 'Request New Link' })
    await expect(requestLinkBtn).toBeVisible()
    await expect(requestLinkBtn).toHaveAttribute('href', '/forgot-password')

    // Crucial check: verify it does NOT redirect to /login
    await page.waitForTimeout(1000)
    expect(page.url()).toContain('/update-password')
  })

  test('UpdatePassword renders Invalid Link UI on URL hash error', async ({ page }) => {
    // Navigate with hash error parameters
    await page.goto('/update-password#error=access_denied&error_description=Token+has+expired')

    await expect(page.getByRole('heading', { name: 'Invalid Link' })).toBeVisible({ timeout: 5000 })
    await expect(page.getByText('Token has expired')).toBeVisible()

    // Crucial check: verify it does NOT redirect to /login
    await page.waitForTimeout(1000)
    expect(page.url()).toContain('/update-password')
  })

  test('UpdatePassword handles malformed percent encoding in hash safely without crashing', async ({ page }) => {
    // Navigate with malformed percent encoding in hash (e.g. %ZZ which causes URIError in decodeURIComponent)
    await page.goto('/update-password#error=access_denied&error_description=Error%ZZ')

    await expect(page.getByRole('heading', { name: 'Invalid Link' })).toBeVisible({ timeout: 5000 })
    await expect(page.getByText('Error%ZZ')).toBeVisible()
    expect(page.url()).toContain('/update-password')
  })

  test('Landing page remains unaffected by Phase 2.1 changes', async ({ page }) => {
    await page.goto('/')

    // Hero title and CTA must render properly
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Start planning free' }).first()).toBeVisible()

    // Planner preview must render
    await expect(page.locator('#preview')).toBeVisible()
  })
})
