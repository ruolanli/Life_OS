import { test, expect, type Page } from '@playwright/test'

async function mockBackend(page: Page, owner = true) {
  await page.route('https://lifeos-test.supabase.co/**', async route => {
    const url = route.request().url()
    let data: unknown = []
    if (url.includes('/auth/v1/token')) data = { access_token: 'test-token', refresh_token: 'test-refresh', token_type: 'bearer', expires_in: 3600, user: { id: '00000000-0000-0000-0000-000000000001', email: 'test@example.com', aud: 'authenticated' } }
    if (url.includes('/rpc/is_workspace_owner')) data = owner
    if (url.includes('/personal_info')) data = { id: 1, avatar: '', notes: '' }
    await route.fulfill({ json: data })
  })
}
async function login(page: Page) {
  await page.goto('/')
  await page.getByLabel('邮箱', { exact: true }).fill('test@example.com')
  await page.getByLabel('密码', { exact: true }).fill('test-password')
  await page.getByRole('button', { name: '进入我的空间' }).click()
}
test('private workspace denies non-owner', async ({ page }) => {
  await mockBackend(page, false); await login(page)
  await expect(page.getByRole('alert')).toContainText('尚未被设为')
  await expect(page.getByRole('navigation')).toHaveCount(0)
})
test('all six modules open, hash navigation and theme survive reload', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message))
  await mockBackend(page); await login(page)
  for (const label of ['我的计划', '专注时光', '生活手记', '小小账本', '关于我', '陪我聊聊']) {
    await page.getByRole('button', { name: label, exact: true }).click()
    await expect(page.locator('.workspace-page:visible')).toHaveCount(1)
    await expect(page.getByText('正在整理你的空间…')).toHaveCount(0)
  }
  await page.getByRole('button', { name: '抹茶拿铁', exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'green')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'green')
  await expect(page.getByRole('navigation')).toBeVisible()
  expect(errors).toEqual([])
  await expect(page.locator('.chat-workspace')).toBeVisible()
  await page.screenshot({ animations: 'disabled', path: 'test-results/workspace-desktop.png', fullPage: true })
})
test('phone layout has no page overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); await mockBackend(page); await login(page)
  for (const label of ['陪我聊聊', '我的计划', '生活手记', '小小账本', '专注时光', '关于我']) {
    await page.getByRole('button', { name: label, exact: true }).click()
    await expect(page.locator('.workspace-page:visible')).toHaveCount(1)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  await page.getByRole('button', { name: '陪我聊聊', exact: true }).click()
  await expect(page.locator('.chat-workspace')).toBeVisible()
  await page.screenshot({ animations: 'disabled', path: 'test-results/workspace-mobile.png', fullPage: true })
})

