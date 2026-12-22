import { expect, test } from '@playwright/test'

test('reviews a revised quote and confirms it by keyboard at 320 px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 })
  // Only this register sees the old catalog. The in-memory API keeps its authoritative price.
  await page.route(
    '**/api/v1/products',
    async (route) => {
      const response = await route.fetch({ maxRetries: 0 })
      expect(response.ok()).toBe(true)
      const { products } = (await response.json()) as {
        products: Array<{ id: string; unitPriceMinor: number }>
      }
      const coffee = products.find((product) => product.id === 'product-coffee-beans')
      if (!coffee) throw new Error('The isolated catalog did not contain the checkout fixture')
      coffee.unitPriceMinor = 1740
      await route.fulfill({ response, json: { products } })
    },
    { times: 1 },
  )
  const attempts: Array<{ key: string; quotedTotalMinor: number }> = []
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/api/v1/sales')) {
      attempts.push({
        key: request.headers()['idempotency-key'],
        quotedTotalMinor: request.postDataJSON().quotedTotalMinor,
      })
    }
  })

  await page.goto('/')
  await page.getByRole('button', { name: /Cashier/ }).click()
  const scan = page.getByRole('textbox', { name: 'Search or scan products' })
  await scan.fill('850000000001')
  await scan.press('Enter')
  await page.getByRole('button', { name: 'Continue to tender' }).press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Choose tender' })
  await expect(dialog.getByText('$18.84', { exact: true })).toBeVisible()

  const conflict = page.waitForResponse(
    (response) => response.url().endsWith('/api/v1/sales') && response.request().method() === 'POST',
  )
  await dialog.getByRole('button', { name: 'Complete sale' }).press('Enter')
  expect((await conflict).status()).toBe(409)
  await expect(dialog.getByRole('status')).toHaveText('Prices changed. Review the updated quote before continuing.')
  await expect(dialog.getByText(/Daybreak Coffee Beans/)).toBeFocused()
  await expect(dialog.getByText('$19.92', { exact: true }).last()).toBeVisible()
  expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
  await page.keyboard.press('Tab')
  await expect(dialog.getByRole('button', { name: 'Back to basket' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(dialog.getByRole('button', { name: 'Accept updated total' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(dialog.getByRole('button', { name: 'Complete sale' })).toBeFocused()
  expect(attempts).toHaveLength(1)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog', { name: 'Receipt' })).toBeVisible()
  await page.unrouteAll({ behavior: 'wait' })
  expect(attempts.map(({ quotedTotalMinor }) => quotedTotalMinor)).toEqual([1884, 1992])
  expect(attempts[0].key).not.toBe(attempts[1].key)
})
