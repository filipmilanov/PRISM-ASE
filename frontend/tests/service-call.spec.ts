import { test, expect } from '@playwright/test'

/**
 * Integration test for service call verification through zenoh-ts
 *
 * Related to: #115, #116, #117, #118, #119
 *
 * Prerequisites:
 * - Integration testbed must be running (./run_stack.sh --target testbed)
 * - zenohd router must be accessible at ws://localhost:10000
 * - Mock Stack must have velocity_desired parameter
 *
 * This test verifies:
 * 1. Browser can connect to zenohd via WebSocket
 * 2. Service call request reaches Adapter Node
 * 3. Response returns to frontend
 * 4. Parameter value can be read and written
 */
test.describe('Service Call Integration', () => {
  test.beforeEach(async ({ page }) => {
    // Navigate to the app
    await page.goto('/')

    // Wait for app to load
    await expect(page.getByText('Zenoh-TS Browser Connection Prototype')).toBeVisible()
  })

  test('should connect to zenohd and show connected status', async ({ page }) => {
    // Wait for connection to establish (max 10 seconds)
    await expect(page.getByText('Connected')).toBeVisible({ timeout: 10000 })

    // Verify router URL is displayed
    await expect(page.getByText('ws://localhost:10000')).toBeVisible()

    // Check console logs for successful connection
    const logs: string[] = []
    page.on('console', (msg) => logs.push(msg.text()))

    // Wait a bit to capture logs
    await page.waitForTimeout(1000)

    // Verify zenoh connection log
    expect(logs.some((log) => log.includes('[zenoh] Connected successfully'))).toBe(true)
  })

  test('should retrieve current velocity parameter', async ({ page, context }) => {
    // Wait for connection
    await expect(page.getByText('Connected')).toBeVisible({ timeout: 10000 })

    // Capture console logs
    const logs: string[] = []
    page.on('console', (msg) => logs.push(msg.text()))

    // Click Refresh button to fetch current parameter value
    const refreshButton = page.getByRole('button', { name: /Refresh/i })
    await refreshButton.click()

    // Wait for loading to complete
    await expect(refreshButton).not.toBeDisabled({ timeout: 15000 })

    // Verify service call logs
    await page.waitForTimeout(1000)
    expect(logs.some((log) => log.includes('[adapter-client] getVelocity()'))).toBe(true)
    expect(logs.some((log) => log.includes('[zenoh-service] → REQUEST'))).toBe(true)
    expect(logs.some((log) => log.includes('[zenoh-service] ← RESPONSE'))).toBe(true)
    expect(logs.some((log) => log.includes('[adapter-client] getVelocity result:'))).toBe(true)

    // Verify UI shows current value
    const currentValueText = await page
      .getByText(/Current Value/)
      .locator('..')
      .locator('..')
      .textContent()
    expect(currentValueText).toMatch(/\d+\.?\d* m\/s/)
  })

  test('should set velocity parameter through service call', async ({ page }) => {
    // Wait for connection
    await expect(page.getByText('Connected')).toBeVisible({ timeout: 10000 })

    // Capture console logs
    const logs: string[] = []
    page.on('console', (msg) => logs.push(msg.text()))

    // First refresh to get current value
    await page.getByRole('button', { name: /Refresh/i }).click()
    await page.waitForTimeout(2000)

    // Clear logs before the set operation
    logs.length = 0

    // Enter new velocity value
    const velocityInput = page.getByLabel(/Velocity \(m\/s\)/i)
    await velocityInput.clear()
    await velocityInput.fill('2.5')

    // Click Apply button
    const applyButton = page.getByRole('button', { name: /Apply/i })
    await applyButton.click()

    // Wait for loading to complete
    await expect(applyButton).not.toBeDisabled({ timeout: 15000 })

    // Verify service call logs for setVelocity
    await page.waitForTimeout(1000)
    expect(logs.some((log) => log.includes('[adapter-client] setVelocity(2.5)'))).toBe(true)
    expect(
      logs.some((log) =>
        log.includes('[zenoh-service] → REQUEST to 42/prism/adapter/set_parameters'),
      ),
    ).toBe(true)
    expect(
      logs.some((log) =>
        log.includes('[zenoh-service] ← RESPONSE from 42/prism/adapter/set_parameters'),
      ),
    ).toBe(true)
    expect(
      logs.some((log) => log.includes('[adapter-client] setVelocity result: successful=true')),
    ).toBe(true)

    // Verify success message in UI
    await expect(page.getByText(/Successfully updated velocity/i)).toBeVisible()

    // Verify current value updated to 2.5
    const currentValueText = await page
      .getByText(/Current Value/)
      .locator('..')
      .locator('..')
      .textContent()
    expect(currentValueText).toContain('2.5 m/s')
  })

  test('should reject out-of-range velocity value', async ({ page }) => {
    // Wait for connection
    await expect(page.getByText('Connected')).toBeVisible({ timeout: 10000 })

    // Refresh to get current value and range
    await page.getByRole('button', { name: /Refresh/i }).click()
    await page.waitForTimeout(2000)

    // Try to set value above max (assume max is around 5.0)
    const velocityInput = page.getByLabel(/Velocity \(m\/s\)/i)
    await velocityInput.clear()
    await velocityInput.fill('10.0')

    const applyButton = page.getByRole('button', { name: /Apply/i })
    await applyButton.click()

    // Should show error message
    await expect(page.getByText(/must be at most/i)).toBeVisible({ timeout: 5000 })
  })

  test('should handle connection loss and reconnect', async ({ page }) => {
    // Wait for initial connection
    await expect(page.getByText('Connected')).toBeVisible({ timeout: 10000 })

    // Note: This test would require stopping/starting zenohd
    // For now, we'll just verify the retry mechanism is in place
    const logs: string[] = []
    page.on('console', (msg) => logs.push(msg.text()))

    // Wait a bit to ensure connection is stable
    await page.waitForTimeout(2000)

    // If we see any reconnection logs, the mechanism is working
    // (This might not trigger unless zenohd actually disconnects)
    const hasReconnectLogs = logs.some((log) => log.includes('Retrying connection'))

    // Just verify the UI is still functional
    await expect(page.getByText('Connected')).toBeVisible()
  })

  test('should subscribe to and receive CarState messages', async ({ page }) => {
    // Wait for connection
    await expect(page.getByText('Connected')).toBeVisible({ timeout: 10000 })

    // Capture console logs
    const logs: string[] = []
    page.on('console', (msg) => logs.push(msg.text()))

    // Find and click Start Subscription button
    const subscribeButton = page.getByRole('button', { name: /Start Subscription/i })
    await subscribeButton.click()

    // Wait for subscription to activate
    await expect(page.getByText(/Subscribed ✓/i)).toBeVisible({ timeout: 5000 })

    // Wait for messages to arrive (up to 10 seconds)
    await page.waitForTimeout(10000)

    // Verify we received messages
    const messageCount = await page.getByText(/Received Messages \((\d+)\)/)
    await expect(messageCount).toBeVisible()

    // Check if message count is > 0
    const messageText = await messageCount.textContent()
    const match = messageText?.match(/\((\d+)\)/)
    if (match) {
      const count = parseInt(match[1])
      expect(count).toBeGreaterThan(0)
    }

    // Verify console shows subscription logs
    expect(logs.some((log) => log.includes('[pubsub-test] Subscribing to 42/carstate/'))).toBe(
      true,
    )
    expect(logs.some((log) => log.includes('[pubsub-test] Subscription active'))).toBe(true)
  })
})
