import { expect, test } from '@playwright/test'

test('keeps the register available when the content model is unavailable and recovers on Retry', async ({ page }) => {
  let requests = 0
  await page.route('**/retailflow-model.json', async (route) => {
    requests += 1
    if (requests === 1) return route.fulfill({ status: 500 })
    return route.continue()
  })
  await page.goto('/')
  await expect(page.getByText('Using the bundled register content.')).toBeVisible()
  await page.getByRole('button', { name: /Cashier/ }).click()
  await expect(page.getByRole('heading', { name: 'Build a basket' })).toBeVisible()
  await page.getByRole('button', { name: 'Retry', exact: true }).press('Enter')
  await expect(page.getByText('Using the bundled register content.')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Build a basket' })).toBeVisible()
  expect(requests).toBe(2)
})
