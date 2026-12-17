import { test, expect } from '@playwright/test'
import { localDate, summarizeTransactions, validAmount, validDate } from '../src/lib/finance-utils'

test('financial totals use cents across a large ledger and exclude income from expense categories', () => {
  const transactions = Array.from({ length: 1200 }, () => ({ type: 'expense' as const, amount: 0.1, category: '餐饮' }))
  const result = summarizeTransactions([...transactions, { type: 'income', amount: 200, category: '工资' }])
  expect(result).toEqual({ totalIncome: 200, totalExpense: 120, balance: 80, byCategory: [{ category: '餐饮', amount: 120 }] })
})

test('category names do not collide with object prototype properties', () => {
  expect(summarizeTransactions([{ type: 'expense', amount: 12.34, category: '__proto__' }]).byCategory)
    .toEqual([{ category: '__proto__', amount: 12.34 }])
})

test('amount validation rejects nonfinite, negative, overly precise and oversized inputs', () => {
  for (const amount of [0, -1, Number.NaN, Infinity, 0.001, 1000000000]) expect(validAmount(amount)).toBe(false)
  for (const amount of [0.01, 1.1, 1234.56, 999999999.99]) expect(validAmount(amount)).toBe(true)
})

test('dates reject calendar rollovers and use the local calendar day', () => {
  expect(validDate('2024-02-29')).toBe(true)
  for (const date of ['2025-02-29', '2026-04-31', '2026-13-01', '', '2026-1-1']) expect(validDate(date)).toBe(false)
  expect(localDate(new Date(2026, 10, 7, 0, 5))).toBe('2026-11-07')
})

async function openWorkspace(page: import('@playwright/test').Page) {
  await page.goto('/')
  await page.getByLabel('邮箱', { exact: true }).fill('test@example.com')
  await page.getByLabel('密码', { exact: true }).fill('test-password')
  await page.getByRole('button', { name: '进入我的空间' }).click()
}

function baseResponse(url: string): unknown {
  if (url.includes('/auth/v1/token')) return { access_token: 'test-token', refresh_token: 'test-refresh', token_type: 'bearer', expires_in: 3600, user: { id: '00000000-0000-0000-0000-000000000001', email: 'test@example.com', aud: 'authenticated' } }
  if (url.includes('/rpc/is_workspace_owner')) return true
  if (url.includes('/personal_info')) return { id: 1, avatar: '', notes: '' }
  return []
}

test('failed transaction save retains the amount and remark for retry', async ({ page }) => {
  await page.route('https://lifeos-test.supabase.co/**', async route => {
    const request = route.request()
    const url = request.url()
    if (url.includes('/transactions') && request.method() === 'POST') {
      await route.fulfill({ status: 503, json: { message: '测试：账本暂时不可用' } }); return
    }
    await route.fulfill({ json: url.includes('/ledgers') ? [{ id: 1, name: '日常账本', description: '', created_at: '2026-11-07' }] : baseResponse(url) })
  })
  await openWorkspace(page)
  await page.getByRole('button', { name: '小小账本', exact: true }).click()
  await page.getByRole('button', { name: '+ 记一笔', exact: true }).click()
  await page.getByLabel('金额（元）').fill('12.34')
  await page.getByLabel('交易备注').fill('输入应保留')
  await page.getByRole('button', { name: '记录', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('测试：账本暂时不可用')
  await expect(page.getByLabel('金额（元）')).toHaveValue('12.34')
  await expect(page.getByLabel('交易备注')).toHaveValue('输入应保留')
})

test('renaming a profile field updates its ID instead of creating a duplicate', async ({ page }) => {
  const changes: { method: string; body: Record<string, unknown> }[] = []
  let field = { id: 7, section_id: 2, key: '爱好', value: '阅读', updated_at: '2026-11-07' }
  await page.route('https://lifeos-test.supabase.co/**', async route => {
    const request = route.request()
    const url = request.url()
    let data = baseResponse(url)
    if (url.includes('/profile_sections')) data = [{ id: 2, name: '生活偏好', icon: '🌱', created_at: '2026-11-07' }]
    if (url.includes('/profile_fields')) {
      if (request.method() === 'PATCH') {
        const body = request.postDataJSON()
        changes.push({ method: request.method(), body })
        field = { ...field, ...body }
        data = field
      } else { data = [field] }
    }
    await route.fulfill({ json: data })
  })
  await openWorkspace(page)
  await page.getByRole('button', { name: '关于我', exact: true }).click()
  await page.getByRole('button', { name: /生活偏好/ }).first().click()
  await page.getByRole('button', { name: '编辑爱好' }).click()
  await page.getByLabel('字段名称').fill('休闲方式')
  await page.getByRole('button', { name: '保存字段' }).click()
  await expect(page.getByRole('button', { name: '编辑休闲方式' })).toBeVisible()
  await expect(page.getByRole('button', { name: '编辑爱好' })).toHaveCount(0)
  expect(changes).toHaveLength(1)
  expect(changes[0].method).toBe('PATCH')
})
