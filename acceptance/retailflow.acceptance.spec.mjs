/* global document, requestAnimationFrame */
import process from 'node:process'
import { URL } from 'node:url'
import { expect, test } from '@playwright/test'

const apiBase = 'http://127.0.0.1:' + (process.env.RETAILFLOW_E2E_API_PORT ?? '5004')

async function signIn(page, role) {
  await page.goto('/')
  await page.getByRole('button', { name: new RegExp(role) }).click()
  await expect(page.getByRole('heading', { name: 'Build a basket' })).toBeVisible()
}

async function scanCoffee(page) {
  const search = page.getByRole('textbox', { name: 'Search or scan products' })
  await search.fill('850000000001')
  await search.press('Enter')
  await expect(page.locator('.cart-line')).toHaveCount(1)
}

test('cashier sale, role denial, supervisor partial return, and admin settings', async ({ page }) => {
  await signIn(page, 'Cashier')
  await scanCoffee(page)
  await page.getByRole('button', { name: 'Add one Daybreak Coffee Beans', exact: true }).click()
  await page.getByRole('button', { name: 'Continue to tender' }).click()
  await page.getByRole('button', { name: 'Complete sale', exact: true }).click()
  const receipt = page.getByRole('dialog', { name: 'Receipt' })
  await expect(receipt).toBeVisible()
  const receiptNumber = await receipt.getByText(/^RF-/).innerText()
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await page.getByRole('button', { name: /^Sales & returns/ }).click()
  await page.getByRole('button', { name: receiptNumber, exact: true }).click()
  await expect(page.getByRole('button', { name: 'Record return', exact: true })).toHaveCount(0)
  const denied = await page.request.patch('http://127.0.0.1:5004/api/v1/settings', {
    data: { demoTaxBasisPoints: 100 },
  })
  expect(denied.status()).toBe(403)
  await page.getByRole('button', { name: 'Sign out', exact: true }).click()
  await page.getByRole('button', { name: /Supervisor Returns/ }).click()
  await page.getByRole('button', { name: /^Sales & returns/ }).click()
  await page.getByRole('button', { name: receiptNumber, exact: true }).click()
  await page.getByRole('button', { name: 'Record return', exact: true }).click()
  await page.getByRole('spinbutton', { name: 'Quantity of Daybreak Coffee Beans to return' }).fill('1')
  await page.getByRole('button', { name: 'Record simulated refund' }).click()
  await expect(page.locator('.sale-detail-panel')).toContainText('Partially returned')
  await page.getByRole('button', { name: /^Inventory/ }).click()
  const coffee = page.getByRole('row').filter({ hasText: 'PAN-2041' })
  await expect(coffee.locator('.stock-count')).toHaveText('17')
  await coffee.getByRole('button', { name: 'Add one Daybreak Coffee Beans', exact: true }).click()
  await expect(coffee.locator('.stock-count')).toHaveText('18')
  await page.getByRole('button', { name: 'Sign out', exact: true }).click()
  await page.getByRole('button', { name: /Store admin Store configuration/ }).click()
  await page.getByRole('button', { name: /^Settings/ }).click()
  await page.getByRole('spinbutton', { name: 'Percentage' }).fill('9')
  await page.getByRole('button', { name: 'Save tax rate' }).click()
  await expect(page.getByRole('spinbutton', { name: 'Percentage' })).toHaveValue('9.00')
})

for (const recovery of ['manual', 'automatic']) {
  test('cash checkout remains pending during failure and syncs once after recovery, ' + recovery, async ({ page }) => {
    await signIn(page, 'Cashier')
    await scanCoffee(page)
    const countBefore = await page.request.get(apiBase + '/api/v1/sales')
    const salesBefore = await countBefore.json()
    await page.route('**/api/v1/sales', (route) =>
      route.request().method() === 'POST' ? route.abort() : route.continue(),
    )
    await page.getByRole('button', { name: 'Continue to tender' }).click()
    await page.getByRole('button', { name: 'Complete sale', exact: true }).click()
    await expect(page.locator('.pending-banner')).toBeVisible()
    await expect(page.getByRole('dialog', { name: 'Receipt' })).toHaveCount(0)
    // Wait for the immediate background attempt to finish before restoring the network.
    await expect(page.locator('.notice-bar')).toContainText('Offline draft needs review')
    const retry = page.getByRole('button', { name: /Retry sync/ })
    await expect(retry).toBeEnabled()
    await page.unroute('**/api/v1/sales')
    if (recovery === 'manual') {
      await retry.click()
    } else {
      await page.reload()
      await expect(page.getByText(/Offline cash sale .* synced/)).toBeVisible()
    }
    await expect(page.locator('.pending-banner')).toHaveCount(0)
    const countAfter = await page.request.get(apiBase + '/api/v1/sales')
    const salesAfter = await countAfter.json()
    expect(salesAfter.sales.length).toBe(salesBefore.sales.length + 1)
  })
}

test('local assets, responsive layouts, keyboard, reduced motion, and receipt print', async ({ page }, info) => {
  const externalRequests = []
  const errors = []
  page.on('request', (request) => {
    if (!['127.0.0.1', 'localhost'].includes(new URL(request.url()).hostname)) {
      externalRequests.push(request.url())
    }
  })
  page.on('pageerror', (error) => errors.push(error.message))
  await page.setViewportSize({ width: 1440, height: 1000 })
  await signIn(page, 'Cashier')
  await expect(page).toHaveTitle('RetailFlow | Point of sale')
  await page.screenshot({ path: info.outputPath('desktop.png'), fullPage: true })
  for (const width of [1280, 1160, 900, 768, 680, 390, 375, 320]) {
    await page.setViewportSize({ width, height: 900 })
    // The responsive navigation finishes its resize on the next paint.
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }
  await page.screenshot({ path: info.outputPath('mobile-320.png'), fullPage: true })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await scanCoffee(page)
  await page.getByRole('button', { name: 'Continue to tender' }).click()
  await expect(page.getByRole('dialog', { name: 'Choose tender' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('button', { name: 'Continue to tender' }).click()
  await page.getByRole('button', { name: 'Complete sale', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Receipt' })).toBeVisible()
  await page.emulateMedia({ media: 'print' })
  await expect(page.locator('.receipt-modal .modal-actions')).toBeHidden()
  await page.screenshot({ path: info.outputPath('receipt-print.png'), fullPage: true })
  expect(externalRequests).toEqual([])
  expect(errors).toEqual([])
})
