import { test, expect, type Page, type Route } from '@playwright/test'
import { localDate, parseFocusTimer, remainingSeconds, type FocusTimer } from '../src/lib/daily-workflows'

const token = { access_token: 'test-token', refresh_token: 'test-refresh', token_type: 'bearer', expires_in: 3600, user: { id: '00000000-0000-0000-0000-000000000001', email: 'test@example.com', aud: 'authenticated' } }
async function mockBackend(page: Page, handler?: (route: Route) => Promise<boolean>) {
  await page.route('https://lifeos-test.supabase.co/**', async route => {
    if (handler && await handler(route)) return
    const url = route.request().url()
    const data = url.includes('/auth/v1/token') ? token : url.includes('/rpc/is_workspace_owner') ? true : url.includes('/personal_info') ? { id: 1, avatar: '', notes: '' } : []
    await route.fulfill({ json: data })
  })
}
async function login(page: Page) {
  await page.goto('/')
  await page.getByLabel('邮箱', { exact: true }).fill('test@example.com')
  await page.getByLabel('密码', { exact: true }).fill('test-password')
  await page.getByRole('button', { name: '进入我的空间' }).click()
  await expect(page.getByRole('navigation')).toBeVisible()
}

test('calendar dates use local midnight and focus time catches up after suspended tabs', () => {
  expect(localDate(new Date(2026, 10, 7, 0, 5))).toBe('2026-11-07')
  const timer: FocusTimer = { id: 'test', task: '阅读', duration: 900, remaining: 900, startedAt: '2026-11-07T00:00:00Z', deadline: 1_000_000, status: 'running' }
  expect(remainingSeconds(timer, 999_999)).toBe(1)
  expect(remainingSeconds(timer, 1_300_000)).toBe(0)
  expect(remainingSeconds({ ...timer, status: 'paused', remaining: 540 }, 1_300_000)).toBe(540)
  expect(parseFocusTimer(JSON.stringify(timer))).toEqual(timer)
  for (const raw of ['{', 'null', '{}', JSON.stringify({ ...timer, deadline: null }), JSON.stringify({ ...timer, duration: -1 }), JSON.stringify({ ...timer, status: 'pending' })]) expect(parseFocusTimer(raw)).toBeNull()
})

test('failed diary save preserves content and a retry saves the same draft', async ({ page }) => {
  let fail = true
  let saved: Record<string, unknown> | null = null
  await mockBackend(page, async route => {
    if (!route.request().url().includes('/diary_entries')) return false
    if (route.request().method() === 'POST') {
      if (fail) await route.fulfill({ status: 503, json: { message: '测试：稍后重试' } })
      else { saved = { ...route.request().postDataJSON(), id: 1 }; await route.fulfill({ json: { id: 1 } }) }
    } else await route.fulfill({ json: saved ? [saved] : [] })
    return true
  })
  await login(page)
  await page.getByRole('button', { name: '生活手记', exact: true }).click()
  await page.getByRole('button', { name: '+ 写一篇手记', exact: true }).click()
  await page.getByLabel('标题 · 可选').fill('雨后散步')
  await page.getByLabel('正文', { exact: true }).fill('今天闻到了桂花的香气。')
  await page.getByRole('button', { name: '保存手记', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('内容仍保留')
  await expect(page.getByLabel('正文', { exact: true })).toHaveValue('今天闻到了桂花的香气。')
  fail = false
  await page.getByRole('button', { name: '保存手记', exact: true }).click()
  await expect(page.getByRole('heading', { name: '雨后散步', exact: true })).toBeVisible()
  await expect(page.getByLabel('正文', { exact: true })).toHaveCount(0)
})

test('late task responses cannot overwrite the newly selected project', async ({ page }) => {
  await mockBackend(page, async route => {
    const url = new URL(route.request().url())
    if (url.pathname.endsWith('/projects')) { await route.fulfill({ json: [{ id: 1, name: '阅读计划', description: '' }, { id: 2, name: '散步计划', description: '' }] }); return true }
    if (!url.pathname.endsWith('/tasks')) return false
    const first = url.searchParams.get('project_id') === 'eq.1'
    if (first) await new Promise(resolve => setTimeout(resolve, 650))
    await route.fulfill({ json: [{ id: first ? 11 : 22, project_id: first ? 1 : 2, title: first ? '读完第一章' : '去公园走走', description: '', status: 'todo', progress: 0, priority: 'medium' }] })
    return true
  })
  await login(page)
  await page.getByRole('button', { name: '我的计划', exact: true }).click()
  await page.getByRole('button', { name: '散步计划', exact: true }).click()
  await expect(page.getByRole('heading', { name: '去公园走走', exact: true })).toBeVisible()
  await page.waitForTimeout(800)
  await expect(page.getByRole('heading', { name: '读完第一章', exact: true })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: '去公园走走', exact: true })).toBeVisible()
})

test('focus pause survives navigation and refresh, then resumes from remaining time', async ({ page }) => {
  await mockBackend(page); await login(page)
  await page.clock.install()
  await page.getByRole('button', { name: '专注时光', exact: true }).click()
  await page.getByRole('button', { name: '15 分', exact: true }).click()
  await page.getByLabel('这段时间，想做什么？').fill('读书')
  await page.getByRole('button', { name: '开始专注', exact: true }).click()
  await page.clock.fastForward(60_000)
  await expect(page.getByRole('timer')).toHaveText('14:00')
  await page.getByRole('button', { name: '暂停一下', exact: true }).click()
  await page.clock.fastForward(120_000)
  await expect(page.getByRole('timer')).toHaveText('14:00')
  await page.getByRole('button', { name: '生活手记', exact: true }).click()
  await page.getByRole('button', { name: '专注时光', exact: true }).click()
  await expect(page.getByRole('timer')).toHaveText('14:00')
  await page.reload()
  await expect(page.getByRole('timer')).toHaveText('14:00')
  await page.getByRole('button', { name: '继续专注', exact: true }).click()
  await page.clock.fastForward(30_000)
  await expect(page.getByRole('timer')).toHaveText('13:30')
})

test('completed focus saves once and retry uses the stable idempotency key', async ({ page }) => {
  const requests: Record<string, unknown>[] = []
  let fail = true
  await mockBackend(page, async route => {
    if (!route.request().url().includes('/pomodoro_sessions') || route.request().method() !== 'POST') return false
    requests.push(route.request().postDataJSON())
    expect(new URL(route.request().url()).searchParams.get('on_conflict')).toBe('client_id')
    await route.fulfill(fail ? { status: 503, json: { message: '测试：断线' } } : { json: { id: 1 } })
    return true
  })
  await login(page)
  await page.clock.install()
  await page.getByRole('button', { name: '专注时光', exact: true }).click()
  await page.getByRole('button', { name: '15 分', exact: true }).click()
  await page.getByLabel('这段时间，想做什么？').fill('整理书桌')
  await page.getByRole('button', { name: '开始专注', exact: true }).click()
  await page.clock.fastForward(900_000)
  await expect(page.getByRole('alert')).toContainText('记录尚未保存')
  expect(requests).toHaveLength(1)
  await page.clock.fastForward(10_000)
  expect(requests).toHaveLength(1)
  fail = false
  await page.getByRole('button', { name: '重试保存记录', exact: true }).click()
  await expect(page.getByText('这一段专注已记录。给自己一点休息时间吧。', { exact: true })).toBeVisible()
  expect(requests).toHaveLength(2)
  expect(requests[0].client_id).toBe(requests[1].client_id)
  expect(requests[1]).toMatchObject({ duration_minutes: 15, status: 'completed' })
})
