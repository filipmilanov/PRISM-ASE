/**
 * E2E-1 — Parameter write journey (FR-02, MS1 acceptance test).
 *
 * SKELETON — `describe.skip` until the stack launcher and a Playwright config are
 * wired up (see README.md). This is the browser automation of the documented MS1
 * acceptance test (wiki Test-Plan/Acceptance-Tests.md → "MS1 — Integration
 * Viability"): drive a real Chromium through the same steps a user follows, then
 * confirm the value reached the ROS 2 backend.
 *
 * Requires the full stack running (e.g. ./run-prism-demo.sh) with the adapter
 * advertising the parameter services over Zenoh.
 */

import { test, expect, type Page, type ConsoleMessage } from '@playwright/test'
import { execFileSync } from 'node:child_process'

const APP_URL = process.env.PRISM_URL ?? 'http://localhost:8080/?zenoh=ws://127.0.0.1:10000'
const CONTROLLER_NODE = '/dv_path_follower'
const PARAM = 'target_speed_mps'
const IN_RANGE = '5.5'
const OUT_OF_RANGE = '-1' // below the min:0 bound in parameterCatalog.ts

function trackConsoleErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('console', (msg: ConsoleMessage) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  page.on('pageerror', (err) => errors.push(String(err)))
  return errors
}

/** Ground truth: read the parameter directly on the ROS 2 side, in-container. */
function backendParam(node: string, name: string): string {
  return execFileSync(
    'docker',
    [
      'compose', '-f', 'ros2-dv-stack/docker-compose.yml', 'exec', '-T', 'adapter',
      'bash', '-lc', `source /opt/ros/humble/setup.bash && ros2 param get ${node} ${name}`,
    ],
    { encoding: 'utf-8' },
  ).trim()
}

test.describe.skip('Parameter write journey', () => {
  test('writes an in-range value and it reaches the ROS 2 backend', async ({ page }) => {
    const errors = trackConsoleErrors(page)

    await page.goto(APP_URL)
    // Wait until the connection badge reports a live link before editing.
    await expect(page.getByText(/connected/i)).toBeVisible({ timeout: 10_000 })

    // Fill the parameter field and apply.
    const field = page.getByLabel(new RegExp(PARAM, 'i'))
    await field.fill(IN_RANGE)
    await page.getByRole('button', { name: /apply/i }).click()

    // The UI confirms success…
    await expect(page.getByText(/success|applied/i)).toBeVisible()
    // …and the value is observable on the ROS 2 backend (the MS1 pass criterion).
    expect(backendParam(CONTROLLER_NODE, PARAM)).toContain(IN_RANGE)

    expect(errors).toHaveLength(0)
  })

  test('rejects an out-of-range value at the UI and never writes it to the backend', async ({
    page,
  }) => {
    await page.goto(APP_URL)
    await expect(page.getByText(/connected/i)).toBeVisible({ timeout: 10_000 })

    const before = backendParam(CONTROLLER_NODE, PARAM)
    await page.getByLabel(new RegExp(PARAM, 'i')).fill(OUT_OF_RANGE)

    // Client-side validation surfaces an error and disables Apply.
    await expect(page.getByText(/must be >= 0|invalid/i)).toBeVisible()
    await expect(page.getByRole('button', { name: /apply/i })).toBeDisabled()

    // Backend is untouched (fail-safe, NFR-10).
    expect(backendParam(CONTROLLER_NODE, PARAM)).toBe(before)
  })
})
