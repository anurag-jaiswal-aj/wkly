import { test, expect, Request } from '@playwright/test'
import {
  createAndSignInTestUser,
  classifyRequestUrl,
  assertSafeUrl,
  assertSafeBrowserRequest,
  getBlockedRequests,
  clearBlockedRequests,
  setupHermeticNetwork,
} from './utils'

test.describe('Browser Network Enforcement & Hermetic Isolation (Sprint 0 - Phase 4.5.0)', () => {
  test('classifyRequestUrl strictly validates Supabase endpoints and blocks unauthorized remote hosts', () => {
    // 1. Loopback addresses (for Vite dev server, preview, and local test navigation)
    expect(classifyRequestUrl('http://localhost:5174/planner').category).toBe('loopback')
    expect(classifyRequestUrl('http://127.0.0.1:5174/src/main.tsx').category).toBe('loopback')
    expect(classifyRequestUrl('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=').category).toBe('loopback')
    expect(classifyRequestUrl('blob:http://localhost:5174/test-uuid').category).toBe('loopback')

    // 2. Google Fonts static assets (intercepted and mocked locally)
    expect(classifyRequestUrl('https://fonts.googleapis.com/css2?family=Inter').category).toBe('fonts')
    expect(classifyRequestUrl('https://fonts.gstatic.com/s/inter/v13/UcCO3FwrK3iLTeHuS_fvQtMwCp50KnMw2boKoduKmMEVuLyfAZ9hjp-Ek-_EeA.woff2').category).toBe('fonts')

    // 3. Legitimate Supabase endpoints (Strict: recognized host AND recognized API path)
    expect(classifyRequestUrl('https://qfntrwggpeptnsxvaoie.supabase.co/rest/v1/tasks').category).toBe('supabase')
    expect(classifyRequestUrl('https://placeholder.supabase.co/auth/v1/user').category).toBe('supabase')
    expect(classifyRequestUrl('http://localhost:54321/auth/v1/user').category).toBe('supabase')
    expect(classifyRequestUrl('http://127.0.0.1:54321/rest/v1/tasks').category).toBe('supabase')

    // 4. Attacker-controlled domains with Supabase-like paths (MUST BE BLOCKED)
    expect(classifyRequestUrl('https://attacker.org/auth/v1/user').category).toBe('blocked')
    expect(classifyRequestUrl('https://attacker.org/rest/v1/tasks').category).toBe('blocked')
    expect(classifyRequestUrl('https://attacker.org/functions/v1/example').category).toBe('blocked')
    expect(classifyRequestUrl('https://attacker.org/storage/v1/s3/upload').category).toBe('blocked')

    // 5. Attacker lookalike domains and subdomains (MUST BE BLOCKED)
    expect(classifyRequestUrl('https://supabase.co.attacker.org/auth/v1/user').category).toBe('blocked')
    expect(classifyRequestUrl('https://evil-supabase.co/auth/v1/user').category).toBe('blocked')
    expect(classifyRequestUrl('https://not-real-supabase.co/rest/v1/tasks').category).toBe('blocked')
    expect(classifyRequestUrl('https://localhost.evil.com/auth/v1/user').category).toBe('blocked')
    expect(classifyRequestUrl('http://127.0.0.1.nip.io/auth/v1/user').category).toBe('blocked')

    // 6. Malformed, protocol-relative, and non-HTTP(S) URLs (MUST BE BLOCKED)
    expect(classifyRequestUrl('https://placeholder.supabase.co/evil').category).toBe('blocked')
    expect(classifyRequestUrl('//attacker.org/auth/v1/user').category).toBe('blocked')
    expect(classifyRequestUrl('//supabase.co/auth/v1/user').category).toBe('blocked')
    expect(classifyRequestUrl('javascript:alert(1)').category).toBe('blocked')
    expect(classifyRequestUrl('file:///etc/passwd').category).toBe('blocked')
    expect(classifyRequestUrl('ftp://attacker.org/data').category).toBe('blocked')
    expect(classifyRequestUrl('not a valid url').category).toBe('blocked')
    expect(classifyRequestUrl('').category).toBe('blocked')
    expect(classifyRequestUrl('   ').category).toBe('blocked')

    // 7. General unauthorized external destinations (MUST BE BLOCKED)
    expect(classifyRequestUrl('https://evil.com/leak').category).toBe('blocked')
    expect(classifyRequestUrl('https://analytics.example.com/collect').category).toBe('blocked')
  })

  test('assertSafeUrl validates localhost/127.0.0.1 and throws on remote or malformed URLs', () => {
    // Valid loopback
    expect(() => assertSafeUrl('http://localhost:5174')).not.toThrow()
    expect(() => assertSafeUrl('http://127.0.0.1:54321')).not.toThrow()

    // Remote URLs throw
    expect(() => assertSafeUrl('https://qfntrwggpeptnsxvaoie.supabase.co')).toThrow(/Outbound network call forbidden to remote instance/)
    expect(() => assertSafeUrl('https://attacker.org')).toThrow(/Outbound network call forbidden to remote instance/)
    expect(() => assertSafeUrl('https://evil.com')).toThrow(/Outbound network call forbidden to remote instance/)
    expect(() => assertSafeUrl('https://localhost.evil.com')).toThrow(/Outbound network call forbidden to remote instance/)

    // Malformed / unsafe protocols throw
    expect(() => assertSafeUrl('')).toThrow(/Safety assertion failed: Invalid URL provided/)
    expect(() => assertSafeUrl('ftp://localhost')).toThrow(/Only http: and https: are allowed/)
  })

  test('assertSafeBrowserRequest permits loopback, fonts, Supabase and throws on forbidden remote URLs', () => {
    expect(() => assertSafeBrowserRequest('http://localhost:5174/')).not.toThrow()
    expect(() => assertSafeBrowserRequest('https://fonts.googleapis.com/css2')).not.toThrow()
    expect(() => assertSafeBrowserRequest('https://qfntrwggpeptnsxvaoie.supabase.co/rest/v1/tasks')).not.toThrow()
    expect(() => assertSafeBrowserRequest('https://attacker.org/auth/v1/user')).toThrow(/Outbound network call forbidden to remote instance/)
    expect(() => assertSafeBrowserRequest('https://attacker.org/rest/v1/tasks')).toThrow(/Outbound network call forbidden to remote instance/)
    expect(() => assertSafeBrowserRequest('https://evil.com/leak')).toThrow(/Outbound network call forbidden to remote instance/)
  })

  test('browser-level enforcement actively aborts unauthorized remote fetch to attacker endpoints', async ({ page }) => {
    const creds = await createAndSignInTestUser(page)
    expect(creds).toBeTruthy()

    clearBlockedRequests(page)

    const failedRequests: { url: string; failure: string | null }[] = []
    page.on('requestfailed', (req: Request) => {
      failedRequests.push({
        url: req.url(),
        failure: req.failure()?.errorText || null,
      })
    })

    // 1. Attempt outbound fetch to attacker domain mimicking Supabase auth
    const authResult = await page.evaluate(async () => {
      try {
        await fetch('https://attacker.org/auth/v1/user', { headers: { Authorization: 'Bearer test' } })
        return { success: true }
      } catch (err: unknown) {
        return {
          success: false,
          errorName: err instanceof Error ? err.name : 'UnknownError',
          errorMessage: err instanceof Error ? err.message : String(err),
        }
      }
    })

    expect(authResult.success).toBe(false)
    expect(authResult.errorName).toBe('TypeError')
    const authFailure = failedRequests.find(r => r.url.includes('attacker.org/auth/v1/user'))
    expect(authFailure).toBeDefined()
    expect(authFailure?.failure).toContain('net::ERR_BLOCKED_BY_CLIENT')

    // 2. Attempt outbound fetch to attacker domain mimicking Supabase REST
    const restResult = await page.evaluate(async () => {
      try {
        await fetch('https://attacker.org/rest/v1/tasks', { method: 'POST', body: JSON.stringify({ title: 'leak' }) })
        return { success: true }
      } catch (err: unknown) {
        return {
          success: false,
          errorName: err instanceof Error ? err.name : 'UnknownError',
          errorMessage: err instanceof Error ? err.message : String(err),
        }
      }
    })

    expect(restResult.success).toBe(false)
    expect(restResult.errorName).toBe('TypeError')
    const restFailure = failedRequests.find(r => r.url.includes('attacker.org/rest/v1/tasks'))
    expect(restFailure).toBeDefined()
    expect(restFailure?.failure).toContain('net::ERR_BLOCKED_BY_CLIENT')

    // Blocked requests log must record both attempts
    const blocked = getBlockedRequests(page)
    expect(blocked.some(b => b.url.includes('attacker.org/auth/v1/user'))).toBe(true)
    expect(blocked.some(b => b.url.includes('attacker.org/rest/v1/tasks'))).toBe(true)
  })

  test('subdomain attack vectors (https://localhost.evil.com) are aborted by client', async ({ page }) => {
    await createAndSignInTestUser(page)
    clearBlockedRequests(page)

    const failedRequests: { url: string; failure: string | null }[] = []
    page.on('requestfailed', (req: Request) => {
      failedRequests.push({
        url: req.url(),
        failure: req.failure()?.errorText || null,
      })
    })

    const fetchResult = await page.evaluate(async () => {
      try {
        await fetch('https://localhost.evil.com/exfiltrate')
        return { success: true }
      } catch (err: unknown) {
        return { success: false, message: err instanceof Error ? err.message : String(err) }
      }
    })

    expect(fetchResult.success).toBe(false)
    const failure = failedRequests.find(r => r.url.includes('localhost.evil.com'))
    expect(failure).toBeDefined()
    expect(failure?.failure).toContain('net::ERR_BLOCKED_BY_CLIENT')
    expect(getBlockedRequests(page).some(b => b.url.includes('localhost.evil.com'))).toBe(true)
  })

  test('legitimate Supabase Cloud endpoints are mocked hermetically', async ({ page }) => {
    await createAndSignInTestUser(page, {
      initialTasks: [
        {
          id: 'task-cloud-mock-1',
          user_id: 'e2e-user',
          title: 'Cloud Mock Task',
          date: '2026-01-01',
          completed: false,
          order_index: 0,
          created_at: '2026-01-01T00:00:00Z',
        },
      ],
    })
    clearBlockedRequests(page)

    const response = await page.evaluate(async () => {
      const res = await fetch('https://placeholder.supabase.co/rest/v1/tasks?select=*', {
        headers: { Accept: 'application/json' },
      })
      return {
        status: res.status,
        data: await res.json(),
      }
    })

    expect(response.status).toBe(200)
    expect(Array.isArray(response.data)).toBe(true)
    expect(response.data.length).toBeGreaterThan(0)
    expect(response.data[0].title).toBe('Cloud Mock Task')
    expect(getBlockedRequests(page)).toHaveLength(0)
  })

  test('direct REST DML is rejected with 403 and unauthenticated RPCs are rejected with 401', async ({ page }) => {
    await createAndSignInTestUser(page)

    const dmlResults = await page.evaluate(async () => {
      const postRes = await fetch('https://placeholder.supabase.co/rest/v1/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Bypass RPC' }),
      })
      const patchRes = await fetch('https://placeholder.supabase.co/rest/v1/tags?id=eq.1', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'hacked' }),
      })
      const deleteRes = await fetch('https://placeholder.supabase.co/rest/v1/subtasks?id=eq.1', {
        method: 'DELETE',
      })
      return {
        postStatus: postRes.status,
        postBody: await postRes.json(),
        patchStatus: patchRes.status,
        deleteStatus: deleteRes.status,
      }
    })

    expect(dmlResults.postStatus).toBe(403)
    expect(dmlResults.postBody.code).toBe('42501')
    expect(dmlResults.patchStatus).toBe(403)
    expect(dmlResults.deleteStatus).toBe(403)

    // Unauthenticated session returns empty REST reads and 401 on RPCs
    const unauthContext = await page.context().browser()!.newContext()
    const unauthPage = await unauthContext.newPage()
    try {
      await setupHermeticNetwork(unauthPage)
      await unauthPage.goto('/')
      const unauthCheck = await unauthPage.evaluate(async () => {
        const readRes = await fetch('https://placeholder.supabase.co/rest/v1/tasks?select=*')
        const rpcRes = await fetch('https://placeholder.supabase.co/rest/v1/rpc/create_task', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ p_title: 'Unauth' }),
        })
        return {
          readStatus: readRes.status,
          readBody: await readRes.json(),
          rpcStatus: rpcRes.status,
        }
      })
      expect(unauthCheck.readStatus).toBe(200)
      expect(unauthCheck.readBody).toEqual([])
      expect(unauthCheck.rpcStatus).toBe(401)
    } finally {
      await unauthContext.close()
    }
  })

  test('unauthenticated landing-page tests retain hermetic network isolation and stay on landing page', async ({ page }) => {
    // Set up network isolation without authenticated session
    await setupHermeticNetwork(page)

    await page.goto('/')
    await expect(page).toHaveTitle(/Wkly/)

    // Confirm URL did NOT redirect to /planner
    expect(page.url()).not.toContain('/planner')
    expect(page.url()).toMatch(/:\d+\/?$/)

    // Verify hero content renders properly
    await expect(page.locator('h1')).toBeVisible()

    // Confirm zero blocked outbound requests and font stubs handled hermetically
    const blocked = getBlockedRequests(page)
    expect(blocked).toHaveLength(0)
  })

  test('localhost dev server assets load seamlessly without being blocked', async ({ page }) => {
    await setupHermeticNetwork(page)
    await page.goto('/')
    await expect(page).toHaveTitle(/Wkly/)

    const blocked = getBlockedRequests(page)
    expect(blocked).toHaveLength(0)
  })

  test('Service workers cannot register and cannot bypass route interception', async ({ page }) => {
    await setupHermeticNetwork(page)
    await page.goto('/')

    const swResult = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) {
        return { supported: false, registered: false }
      }
      try {
        await navigator.serviceWorker.register('/sw.js')
        return { supported: true, registered: true }
      } catch (err: unknown) {
        return {
          supported: true,
          registered: false,
          error: err instanceof Error ? err.message : String(err),
        }
      }
    })

    // Service worker registration MUST fail
    expect(swResult.registered).toBe(false)
  })
})
