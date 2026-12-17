import { test, expect, type Page, type Route } from '@playwright/test'
import { buildConversation, deletionIds, findUserMessage } from '../src/lib/chat-context'
import { normalizeChatMarkdown, splitChatMessages } from '../src/lib/chat-markdown'
import type { Message } from '../src/types'

const message = (id: number, role: Message['role'], content: string): Message => ({ id, dbId: id, role, content, created_at: '2026-11-07T10:00:00Z' })

test('regeneration submits the chosen user message exactly once and excludes later history', () => {
  const history = [message(1, 'user', '第一问'), message(2, 'assistant', '第一答'), message(3, 'user', '第二问'), message(4, 'assistant', '第二答')]
  const index = findUserMessage(history, 4)
  const context = buildConversation(history.slice(0, index), history[index].content, 'system')
  expect(context.map(item => item.content)).toEqual(['system', '第一问', '第一答', '第二问'])
  expect(findUserMessage(history, 999)).toBe(-1)
})

test('context limits history and never replays orphan tool messages', () => {
  const history = Array.from({ length: 60 }, (_, id) => message(id, 'user', String(id)))
  history.push(message(61, 'tool', 'orphan result'))
  const context = buildConversation(history, 'current', 'system')
  expect(context).toHaveLength(52)
  expect(context[1].content).toBe('10')
  expect(context.some(item => item.role === 'tool')).toBe(false)
})

test('deleting an unanswered user message preserves the following user message', () => {
  expect(deletionIds([message(1, 'user', 'a'), message(2, 'user', 'b'), message(3, 'assistant', 'c')], 1)).toEqual([1])
  expect(deletionIds([message(1, 'user', 'a'), message(2, 'assistant', 'b')], 1)).toEqual([1, 2])
})

async function setup(page: Page, history: Message[] = [], intercept?: (route: Route) => Promise<boolean>) {
  await page.route('https://lifeos-test.supabase.co/**', async route => {
    if (await intercept?.(route)) return
    const request = route.request(), url = request.url()
    let data: unknown = []
    if (url.includes('/auth/v1/token')) data = { access_token: 'test-token', refresh_token: 'test-refresh', token_type: 'bearer', expires_in: 3600, user: { id: '00000000-0000-0000-0000-000000000001', email: 'test@example.com', aud: 'authenticated' } }
    if (url.includes('/rpc/is_workspace_owner')) data = true
    if (url.includes('/personal_info')) data = { id: 1, avatar: '', notes: '' }
    if (url.includes('/chat_sessions')) data = [{ id: 1, title: '测试对话', personality: 'default', created_at: '2026-11-07T10:00:00Z' }]
    if (url.includes('/chat_history')) {
      if (request.method() === 'POST') {
        const body = request.postDataJSON()
        const saved = message((history.at(-1)?.id || 0) + 1, body.role, body.content)
        history.push(saved); data = saved
      } else data = [...history].reverse()
    }
    await route.fulfill({ json: data })
  })
  await page.goto('/')
  await page.getByLabel('邮箱', { exact: true }).fill('test@example.com')
  await page.getByLabel('密码', { exact: true }).fill('test-password')
  await page.getByRole('button', { name: '进入我的空间' }).click()
  await expect(page.getByLabel('发送给 Life OS 的消息')).toBeEnabled()
}

test('chat wrappers and LaTeX shortcuts leave fenced, inline and indented code untouched', () => {
  const source = ['<message>**第一段**</message>', '', '`<message>内联</message>`', '', '~~~xml', '<message>保留</message>', '\\(x\\)', '~~~', '',
    '    <message>缩进代码</message>', '', '公式 \\(x^2\\)，独立公式 \\[x+1\\]。'].join('\n')
  const normalized = normalizeChatMarkdown(source)
  expect(normalized).toContain('**第一段**\n\n')
  expect(normalized).toContain('`<message>内联</message>`')
  expect(normalized).toContain('~~~xml\n<message>保留</message>\n\\(x\\)\n~~~')
  expect(normalized).toContain('    <message>缩进代码</message>')
  expect(normalized).toContain('公式 $x^2$，独立公式 \n\n$$\nx+1\n$$\n\n。')
})

test('explicit message wrappers split bubbles while keeping outside text, nested wrappers and code', () => {
  expect(splitChatMessages('开头\n<message>**一**</message><message>二</message>\n结尾'))
    .toEqual(['开头\n', '**一**', '二', '\n结尾'])
  expect(splitChatMessages('```xml\n<message>示例</message>\n```\n<message>正文</message>'))
    .toEqual(['```xml\n<message>示例</message>\n```\n', '正文'])
  expect(splitChatMessages('<message>外层<message>内层</message></message><message> '))
    .toEqual(['外层<message>内层</message>', '<message> '])
  expect(splitChatMessages('<message> </message>')).toEqual([])
  expect(splitChatMessages('<message>未闭合')).toEqual(['<message>未闭合'])
})

test('new replies stagger explicit bubbles, and saved replies display together on reload', async ({ page }) => {
  const content = '<message>**先看这条**</message>\n<message>再看这条</message>\n<message>最后一条</message>'
  const history: Message[] = []
  await setup(page, history, async route => {
    if (!route.request().url().includes('/functions/v1/chat')) return false
    await route.fulfill({ json: { choices: [{ message: { role: 'assistant', content } }] } })
    return true
  })
  await page.getByLabel('发送给 Life OS 的消息').fill('请分三条说')
  await page.getByRole('button', { name: '发送消息', exact: true }).click()
  const reply = page.locator('[data-message-role="assistant"]')
  const bubbles = reply.locator('.markdown-body')
  await expect(bubbles).toHaveCount(3)
  await expect(bubbles.nth(0).locator('strong')).toHaveText('先看这条')
  await expect(bubbles.nth(1)).toHaveCSS('animation-delay', '0.24s')
  await expect(bubbles.nth(2)).toBeVisible()
  await expect(reply.getByRole('button', { name: '重试', exact: true })).toHaveCount(1)
  expect(history.filter(item => item.role === 'assistant').map(item => item.content)).toEqual([content])
  await page.reload()
  await expect(bubbles).toHaveCount(3)
  await expect(bubbles.nth(2)).toHaveCSS('animation-name', 'none')
})

test('stored AI replies render Markdown, math, safe HTML and opt-in images', async ({ page }) => {
  const content = [
    '<message>', '## 课程笔记', '', '**重点** 与 ~~删掉~~', '', '- [x] 已完成', '',
    '| 术语 | 说明 |', '| --- | :---: |', '| ROS | 机器人操作系统 |', '',
    '行内公式 $x^2$ 和 \\(y^2\\)。', '', '\\[', '\\frac{1}{2}', '\\]', '',
    '```js', 'const text = "<message>例子</message>"', '```', '',
    '<details><summary>展开更多</summary><p>补充说明<br>第二行</p></details>', '',
    '<style>.markdown-body { display:none }</style>', '<script></script>', '',
    '![示意图](https://images.example.org/example.png)', '',
    '[查看注释](#user-content-fn-1) 与正常的脚注[^1]。', '', '[^1]: 注释内容。', '',
    '[官方网站](https://example.org) [本机路径](file:///unused.txt)', '', '</message>',
  ].join('\n')
  let imageRequests = 0
  await page.route('https://images.example.org/**', async route => {
    imageRequests++
    await route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20"/></svg>' })
  })
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text: string) => { document.body.dataset.clipboard = text } } })
  })
  await setup(page, [message(1, 'assistant', content)])
  const reply = page.locator('.markdown-body')
  await expect(reply.getByRole('heading', { name: '课程笔记' })).toBeVisible()
  await expect(reply.getByRole('table').getByRole('cell', { name: 'ROS' })).toBeVisible()
  await expect(reply.getByRole('checkbox')).toBeChecked()
  await expect(reply.locator('.katex')).toHaveCount(3)
  await expect(reply.locator('.katex-display')).toHaveCount(1)
  await expect(reply.locator('.hljs-keyword')).toHaveText('const')
  await expect(reply.locator('pre')).toContainText('<message>例子</message>')
  await reply.getByRole('button', { name: '复制代码' }).click()
  await expect(page.locator('body')).toHaveAttribute('data-clipboard', 'const text = "<message>例子</message>"')
  await reply.getByText('展开更多', { exact: true }).click()
  await expect(reply.getByText('第二行')).toBeVisible()
  await expect(reply.locator('details br')).toHaveCount(1)
  await expect(reply.locator('style, script, message')).toHaveCount(0)
  await expect(reply.getByRole('link', { name: '本机路径' })).toHaveCount(0)
  await expect(reply.getByRole('link', { name: '官方网站' })).toHaveAttribute('href', 'https://example.org/')
  await reply.getByRole('link', { name: '查看注释' }).click()
  expect(new URL(page.url()).hash).toBe('')
  await expect(reply.getByText('注释内容。', { exact: false })).toBeVisible()
  expect(imageRequests).toBe(0)
  await reply.getByRole('button', { name: '加载图片 · 示意图' }).click()
  await expect(reply.getByRole('img', { name: '示意图' })).toBeVisible()
  await expect.poll(() => imageRequests).toBe(1)
})

test('failed user-message save preserves the input and does not call AI', async ({ page }) => {
  let aiCalls = 0
  await setup(page, [], async route => {
    if (route.request().url().includes('/functions/v1/chat')) aiCalls++
    if (route.request().url().includes('/chat_history') && route.request().method() === 'POST') {
      await route.fulfill({ status: 503, json: { message: 'temporarily unavailable' } }); return true
    }
    return false
  })
  const input = page.getByLabel('发送给 Life OS 的消息')
  await input.fill('不要弄丢这段想法')
  await page.getByRole('button', { name: '发送消息', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('输入内容已保留')
  await expect(input).toHaveValue('不要弄丢这段想法')
  expect(aiCalls).toBe(0)
})

test('rapid duplicate submissions produce one user message and one AI request', async ({ page }) => {
  const history: Message[] = []
  let aiCalls = 0
  let release: () => void = () => {}
  const gate = new Promise<void>(resolve => { release = resolve })
  await setup(page, history, async route => {
    if (!route.request().url().includes('/functions/v1/chat')) return false
    aiCalls++
    await gate
    await route.fulfill({ json: { choices: [{ message: { role: 'assistant', content: '一起开始吧。' } }] } })
    return true
  })
  await page.getByLabel('发送给 Life OS 的消息').fill('帮我安排今天')
  await page.getByRole('button', { name: '发送消息', exact: true }).evaluate(button => { (button as HTMLButtonElement).click(); (button as HTMLButtonElement).click() })
  await expect(page.getByLabel('发送给 Life OS 的消息')).toBeDisabled()
  await expect.poll(() => aiCalls).toBe(1)
  expect(history.filter(item => item.role === 'user')).toHaveLength(1)
  release()
  await expect(page.getByText('一起开始吧。', { exact: true })).toBeVisible()
  expect(history).toHaveLength(2)
})

test('AI failure keeps the saved user message without inserting an error as an assistant', async ({ page }) => {
  const history: Message[] = []
  await setup(page, history, async route => {
    if (!route.request().url().includes('/functions/v1/chat')) return false
    await route.fulfill({ status: 503, json: { error: 'not configured' } }); return true
  })
  await page.getByLabel('发送给 Life OS 的消息').fill('今天有点累')
  await page.getByRole('button', { name: '发送消息', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('AI 服务尚未配置')
  await expect(page.getByText('今天有点累', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '重试', exact: true })).toBeEnabled()
  expect(history.map(item => item.role)).toEqual(['user'])
})

for (const confirm of [false, true]) {
  test(`AI task deletion ${confirm ? 'deletes only the confirmed task' : 'does not delete after cancellation'}`, async ({ page }) => {
    const task = { id: 3, title: '梳理实习方向', projects: { name: '求职计划' } }
    const deletes: URL[] = []
    let prompt = ''
    let toolWasAdvertised = false
    await setup(page, [], async route => {
      const request = route.request()
      const url = new URL(request.url())
      if (url.pathname === '/rest/v1/tasks') {
        if (request.method() === 'DELETE') deletes.push(url)
        await route.fulfill({ json: request.method() === 'DELETE' ? [{ id: task.id }] : [task] })
        return true
      }
      if (url.pathname !== '/functions/v1/chat') return false
      const { messages, tools } = request.postDataJSON()
      toolWasAdvertised = tools.some((tool: { function: { name: string } }) => tool.function.name === 'delete_task')
      const latest = messages.at(-1)
      const reply = latest.role === 'tool' ? { content: latest.content } : {
        content: null, tool_calls: [{ id: 'delete-task-3', type: 'function', function: { name: 'delete_task', arguments: '{"task_id":3}' } }],
      }
      await route.fulfill({ json: { choices: [{ message: { role: 'assistant', ...reply } }] } })
      return true
    })
    page.once('dialog', async dialog => {
      prompt = dialog.message()
      if (confirm) await dialog.accept()
      else await dialog.dismiss()
    })
    await page.getByLabel('发送给 Life OS 的消息').fill('删除任务 3')
    await page.getByRole('button', { name: '发送消息', exact: true }).click()
    await expect(page.getByText(confirm ? '已删除任务 #3「梳理实习方向」及其进度日志。' : '用户取消了删除，任务没有修改。不要再次尝试。', { exact: true })).toBeVisible()
    expect(prompt).toContain('任务 #3「梳理实习方向」')
    expect(prompt).toContain('所属计划：求职计划')
    expect(toolWasAdvertised).toBe(true)
    expect(deletes.map(url => [url.searchParams.get('id'), url.searchParams.get('title')])).toEqual(confirm ? [['eq.3', 'eq.梳理实习方向']] : [])
  })
}

test('retry replaces the selected branch atomically and survives reload', async ({ page }) => {
  const history = [message(1, 'user', '第一问'), message(2, 'assistant', '旧的第一答'), message(3, 'user', '后续问题'), message(4, 'assistant', '后续回答')]
  let sentContext: Array<{ content: string }> = []
  let rpcCalls = 0
  await setup(page, history, async route => {
    const url = route.request().url()
    if (url.includes('/functions/v1/chat')) {
      sentContext = route.request().postDataJSON().messages
      await route.fulfill({ json: { choices: [{ message: { role: 'assistant', content: '新的第一答' } }] } }); return true
    }
    if (url.includes('/rpc/replace_chat_turn')) {
      rpcCalls++
      const body = route.request().postDataJSON()
      expect(body.p_message_id).toBe(1)
      history.splice(0, history.length, message(1, 'user', body.p_content), message(5, 'assistant', body.p_reply))
      await route.fulfill({ json: history[1] }); return true
    }
    return false
  })
  page.on('dialog', dialog => dialog.accept())
  await page.getByRole('button', { name: '重试', exact: true }).first().click()
  await expect(page.getByText('新的第一答', { exact: true })).toBeVisible()
  expect(sentContext.filter(item => item.content === '第一问')).toHaveLength(1)
  expect(sentContext.some(item => item.content === '后续问题')).toBe(false)
  expect(rpcCalls).toBe(1)
  await expect(page.getByText('后续问题', { exact: true })).toHaveCount(0)
  await page.reload()
  await expect(page.getByText('新的第一答', { exact: true })).toBeVisible()
  await expect(page.getByText('旧的第一答', { exact: true })).toHaveCount(0)
})
