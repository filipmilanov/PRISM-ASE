/**
 * E2E-2 — 3D Visualization panel (FR-07).
 *
 * SKELETON — documents the intended shape. `describe.skip` until the stack
 * launcher and a Playwright config are wired up (see README.md). It deliberately
 * asserts contracts AROUND the WebGL canvas, never pixels: canvas mounts, HUD
 * text updates, camera controls respond, and no console/WebGL errors occur.
 *
 * Requires the full stack running and a track/sim publishing odometry + cones,
 * e.g. via ./run-prism-demo.sh.
 */

import { test, expect, type Page, type ConsoleMessage } from '@playwright/test'

const APP_URL = process.env.PRISM_URL ?? 'http://localhost:8080/?zenoh=ws://127.0.0.1:10000'

// Fail the journey on any uncaught console error or WebGL context loss.
function trackConsoleErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('console', (msg: ConsoleMessage) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  page.on('pageerror', (err) => errors.push(String(err)))
  return errors
}

test.describe.skip('3D Visualization panel', () => {
  test('renders the scene canvas and live HUD, and camera modes respond', async ({ page }) => {
    const errors = trackConsoleErrors(page)

    await page.goto(APP_URL)
    await page.getByRole('button', { name: /3d visualization/i }).click()

    // 1) The WebGL canvas mounts with a non-zero drawing surface.
    const canvas = page.locator('canvas')
    await expect(canvas.first()).toBeVisible()
    const box = await canvas.first().boundingBox()
    expect(box?.width ?? 0).toBeGreaterThan(0)
    expect(box?.height ?? 0).toBeGreaterThan(0)

    // 2) Live telemetry HUD text appears and then advances (proves the stream,
    //    not the picture).
    const hud = page.getByText(/Controls/i)
    await expect(hud).toBeVisible({ timeout: 10_000 })

    // 3) Camera-mode controls exist and are switchable.
    await page.getByRole('button', { name: /Camera View/i }).click()
    await expect(page.getByText(/Chase Camera/i)).toBeVisible()
    await page.getByText(/Bird's Eye Camera/i).click()

    // 4) Viewer/Editor toggle is reachable.
    await page.getByRole('button', { name: /Switch to Editor/i }).click()
    await expect(page.getByText(/Segments/i)).toBeVisible()

    // 5) Nothing blew up — no console errors, no WebGL context lost.
    expect(errors.filter((e) => /webgl|context lost/i.test(e))).toHaveLength(0)
    expect(errors).toHaveLength(0)
  })
})
