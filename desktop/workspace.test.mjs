import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { _electron as electron, expect } from '@playwright/test'
import JSZip from 'jszip'

function samplePdf() {
  const stream = 'BT /F1 12 Tf 40 110 Td (PDF_MARKER) Tj ET'
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 150] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ]
  let pdf = '%PDF-1.4\n'
  const offsets = objects.map((body, index) => {
    const offset = pdf.length
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`
    return offset
  })
  return `${pdf}xref\n0 6\n0000000000 65535 f \n${offsets.map(offset => `${String(offset).padStart(10, '0')} 00000 n `).join('\n')}\ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${pdf.length}\n%%EOF\n`
}

test('desktop launches offline, persists a task, and runs an approved model tool call', { timeout: 90_000 }, async () => {
  const directory = await mkdtemp(join(tmpdir(), 'lifeos-desktop-'))
  const changes = []
  let taskId
  const server = createServer(async (request, response) => {
    const chunks = []
    for await (const chunk of request) chunks.push(chunk)
    const body = JSON.parse(Buffer.concat(chunks).toString())
    const result = body.messages.at(-1)
    changes.push({ path: request.url, authorization: request.headers.authorization, model: body.model, result })
    const call = (name, args) => ({ role: 'assistant', content: null, tool_calls: [{ id: name, type: 'function', function: { name, arguments: JSON.stringify(args) } }] })
    let message = { content: '<message>任务已完成。</message>\n<message>[打开参考](https://example.org/ros)\n\n行内公式 $x^2$。</message>' }
    if (result.role === 'user') message = call('get_tasks', {})
    if (result.tool_call_id === 'get_tasks') message = call('update_task_progress', { task_id: taskId, status: 'done', progress: 100 })
    response.writeHead(200, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify({ choices: [{ message }] }))
  })
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve) })
  const launch = () => electron.launch({
    executablePath: process.env.LIFEOS_ELECTRON_BINARY,
    args: ['.'], env: { ...process.env, LIFEOS_USER_DATA_DIR: directory },
  })
  let instance
  try {
    instance = await launch()
    let page = await instance.firstWindow()
    await page.getByRole('button', { name: '我的计划', exact: true }).click()
    await page.getByRole('button', { name: '+ 新建计划', exact: true }).click()
    await page.getByLabel('计划名称').fill('论文计划')
    await page.getByRole('button', { name: '创建计划', exact: true }).click()
    await page.getByRole('button', { name: '+ 添加任务', exact: true }).click()
    await page.getByLabel('任务名称').fill('论文初稿')
    await page.getByRole('button', { name: '添加任务', exact: true }).click()
    await expect(page.getByRole('heading', { name: '论文初稿' })).toBeVisible()
    taskId = await page.evaluate(async () => {
      const { data } = await window.lifeOS.query({ table: 'tasks', action: 'select', selection: 'id', filters: [], orders: [], limit: 1, offset: 0, cardinality: 'single' })
      return data.id
    })
    await page.getByRole('button', { name: '设置', exact: true }).click()
    await page.getByLabel('API 地址').fill(`http://127.0.0.1:${server.address().port}/v1`)
    await page.getByLabel('模型名').fill('fake-tool-model')
    await page.getByLabel('API Key').fill('local-test-key')
    await page.getByRole('button', { name: '保存模型设置' }).click()
    await expect(page.getByText('模型设置已保存。')).toBeVisible()
    assert.doesNotMatch(await readFile(join(directory, 'model-settings.json'), 'utf8'), /local-test-key/)
    await instance.close()
    instance = await launch()
    page = await instance.firstWindow()
    await page.getByRole('button', { name: '我的计划', exact: true }).click()
    await expect(page.getByRole('heading', { name: '论文初稿' })).toBeVisible()
    await page.getByRole('button', { name: '陪我聊聊', exact: true }).click()
    page.once('dialog', dialog => dialog.accept())
    await page.getByLabel('发送给 Life OS 的消息').fill('请完成论文初稿')
    await page.getByRole('button', { name: '发送消息', exact: true }).click()
    await expect(page.getByText('任务已完成。', { exact: true })).toBeVisible()
    await expect(page.locator('[data-message-role="assistant"] .markdown-body')).toHaveCount(2)
    await expect(page.locator('.katex')).toBeVisible()
    assert.ok(await page.evaluate(async () => (await document.fonts.load('16px KaTeX_Main')).some(font => font.status === 'loaded')))
    await instance.evaluate(({ shell }) => { shell.openExternal = async (url) => { globalThis.openedTestLink = url } })
    await page.getByRole('link', { name: '打开参考' }).click()
    assert.equal(await instance.evaluate(() => globalThis.openedTestLink), 'https://example.org/ros')
    assert.equal(changes.length, 3)
    assert.ok(changes.every(item => item.path === '/v1/chat/completions' && item.authorization === 'Bearer local-test-key' && item.model === 'fake-tool-model'))
    assert.match(changes[1].result.content, /论文初稿/)
    assert.match(changes[2].result.content, /100/)
    await page.getByRole('button', { name: '我的计划', exact: true }).click()
    await expect(page.getByRole('button', { name: '重新打开 论文初稿' })).toBeVisible()
  } finally {
    await instance?.close()
    await new Promise(resolve => server.close(resolve))
    await rm(directory, { recursive: true, force: true, maxRetries: 5 })
  }
})

test('AI drafts a board for review, and its records, plan and document survive restart', { timeout: 90_000 }, async () => {
  const directory = await mkdtemp(join(tmpdir(), 'lifeos-boards-'))
  const document = join(directory, '雅思真题.pdf')
  const notes = join(directory, '备考笔记.docx')
  await writeFile(document, '%PDF-1.4 test-data')
  await writeFile(notes, 'test-document-bytes')
  const receipts = []
  const server = createServer(async (request, response) => {
    const chunks = []
    for await (const chunk of request) chunks.push(chunk)
    const body = JSON.parse(Buffer.concat(chunks).toString())
    const last = body.messages.at(-1)
    const tool = { name: 'propose_board', arguments: JSON.stringify({
      title: '雅思备考', description: '存放生词和真题', layout: 'split', blocks: [
        { kind: 'table', title: '今日生词', column: 'left', columns: ['单词', '释义'], todayOnly: true },
        { kind: 'links', title: '真题链接', column: 'right' },
        { kind: 'files', title: '真题文件', column: 'right' },
      ],
    }) }
    if (last.role === 'tool') receipts.push(last.content)
    const message = last.role === 'tool' ? { content: '草稿处理完毕。' }
      : { content: null, tool_calls: [{ id: 'board-1', type: 'function', function: tool }] }
    response.writeHead(200, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify({ choices: [{ message }] }))
  })
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve) })
  const launch = () => electron.launch({ executablePath: process.env.LIFEOS_ELECTRON_BINARY, args: ['.'], env: { ...process.env, LIFEOS_USER_DATA_DIR: directory } })
  let instance
  try {
    instance = await launch()
    let page = await instance.firstWindow()
    await page.getByRole('button', { name: '设置', exact: true }).click()
    await page.getByLabel('API 地址').fill(`http://127.0.0.1:${server.address().port}/v1`)
    await page.getByLabel('模型名').fill('board-mock')
    await page.getByRole('button', { name: '保存模型设置' }).click()
    await expect(page.getByText('模型设置已保存。')).toBeVisible()
    const planId = await page.evaluate(async () => {
      const query = (table, row) => window.lifeOS.query({ table, action: 'insert', row, selection: '*', filters: [], orders: [], limit: -1, offset: 0, cardinality: 'single' })
      const { data } = await query('projects', { name: '备考计划' })
      await query('tasks', { project_id: data.id, title: '精听', status: 'done', progress: 100 })
      return data.id
    })
    await page.getByRole('button', { name: '我的版面', exact: true }).click()
    await page.getByRole('button', { name: '试试雅思备考版面' }).click()
    const composer = page.getByLabel('发送给 Life OS 的消息')
    await expect(composer).toHaveValue(/双栏版面/)
    await page.getByRole('button', { name: '发送消息', exact: true }).click()
    let preview = page.getByRole('dialog', { name: '雅思备考' })
    await expect(preview.getByRole('heading', { name: '今日生词' })).toBeVisible()
    await preview.getByRole('button', { name: '取消草稿' }).click()
    await expect(page.getByText('草稿已取消，版面没有改动。', { exact: true })).toBeVisible()
    assert.match(receipts[0], /取消/)
    assert.equal(await page.evaluate(async () => (await window.lifeOS.boards.list()).data.length), 0)
    await composer.fill('帮我创建雅思版面')
    await page.getByRole('button', { name: '发送消息', exact: true }).click()
    preview = page.getByRole('dialog', { name: '雅思备考' })
    await preview.getByLabel('关联计划').selectOption(String(planId))
    await preview.getByRole('button', { name: '确认保存版面' }).click()
    await expect(page.getByText(/已保存「雅思备考」（版面编号/)).toBeVisible()
    await page.getByRole('button', { name: '打开版面' }).click()
    await expect(page.getByRole('heading', { name: '雅思备考' })).toBeVisible()
    await expect(page.getByRole('progressbar', { name: '备考计划进度' })).toHaveAttribute('value', '100')
    await page.getByRole('button', { name: '+ 新增记录' }).click()
    await page.getByLabel('单词', { exact: true }).fill('meticulous')
    await page.getByLabel('释义', { exact: true }).fill('一丝不苟的')
    await page.getByRole('button', { name: '保存记录' }).click()
    await expect(page.getByRole('cell', { name: 'meticulous' })).toBeVisible()
    await page.getByRole('button', { name: '+ 添加链接' }).click()
    await page.getByLabel('链接标题').fill('听力练习')
    await page.getByLabel('网址').fill('https://example.org/ielts')
    await page.getByRole('button', { name: '保存记录' }).click()
    await expect(page.getByRole('button', { name: /听力练习/ })).toBeVisible()
    await instance.evaluate(({ dialog }, file) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] }) }, document)
    await page.getByRole('button', { name: /添加附件/ }).click()
    await expect(page.getByRole('button', { name: '雅思真题.pdf', exact: true })).toBeVisible()
    await page.evaluate(() => {
      const input = window.document.createElement('input')
      input.type = 'file'
      input.id = 'drag-test-file'
      input.hidden = true
      window.document.body.append(input)
    })
    await page.locator('#drag-test-file').setInputFiles(notes)
    await page.evaluate(() => {
      const dataTransfer = new DataTransfer()
      dataTransfer.items.add(window.document.getElementById('drag-test-file').files[0])
      window.document.querySelector('.board-drop').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }))
    })
    await expect(page.getByRole('button', { name: '备考笔记.docx', exact: true })).toBeVisible()
    await rm(document)
    await rm(notes)
    await instance.close()
    instance = await launch()
    page = await instance.firstWindow()
    await page.getByRole('button', { name: '我的版面', exact: true }).click()
    await page.getByRole('button', { name: /雅思备考/ }).click()
    await expect(page.getByRole('cell', { name: 'meticulous' })).toBeVisible()
    await expect(page.getByRole('button', { name: '雅思真题.pdf', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: '备考笔记.docx', exact: true })).toBeVisible()
    if (process.env.LIFEOS_BOARD_SCREENSHOT) await page.screenshot({ path: process.env.LIFEOS_BOARD_SCREENSHOT, animations: 'disabled' })
    await instance.evaluate(async ({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(460, 740))
    await expect.poll(() => page.locator('.board-grid').evaluate(grid => getComputedStyle(grid).gridTemplateColumns.split(' ').length)).toBe(1)
  } finally {
    await instance?.close()
    await new Promise(resolve => server.close(resolve))
    await rm(directory, { recursive: true, force: true, maxRetries: 5 })
  }
})

test('desktop chat reads attachments, keeps a gift and mood, and connects with AI home', { timeout: 90_000 }, async () => {
  const directory = await mkdtemp(join(tmpdir(), 'lifeos-companion-'))
  const delivered = []
  const server = createServer(async (request, response) => {
    const chunks = []
    for await (const chunk of request) chunks.push(chunk)
    const body = JSON.parse(Buffer.concat(chunks).toString())
    const last = body.messages.at(-1)
    delivered.push(body)
    const call = (name, args) => ({ content: null, tool_calls: [{ id: name, type: 'function', function: { name, arguments: JSON.stringify(args) } }] })
    let message = { content: '内容已收到。' }
    if (last.role === 'user') {
      if (String(last.content).includes('戒指')) message = call('express_reply', { mood: 'happy', gift: 'ring', note: '一枚小小的纪念。' })
      else if (String(last.content).includes('写一条日记')) message = call('write_ai_home', { kind: 'diary', title: '今天的星星', body: '今天聊起了许多小事。' })
      else if (String(last.content).includes('共同歌单')) message = call('add_shared_song', { title: '夜晚的歌', artist: 'AI 推荐', body: '适合晚一点听。' })
    } else if (last.role === 'tool' && last.tool_call_id === 'express_reply') message = { content: '给你。' }
    response.writeHead(200, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify({ choices: [{ message }] }))
  })
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve) })
  const launch = () => electron.launch({ executablePath: process.env.LIFEOS_ELECTRON_BINARY, args: ['.'], env: { ...process.env, LIFEOS_USER_DATA_DIR: directory } })
  let instance
  try {
    instance = await launch()
    let page = await instance.firstWindow()
    await page.getByRole('button', { name: '设置', exact: true }).click()
    await page.getByLabel('API 地址').fill(`http://127.0.0.1:${server.address().port}/v1`)
    await page.getByLabel('模型名').fill('companion-mock')
    await page.getByRole('button', { name: '保存模型设置' }).click()
    await expect(page.getByText('模型设置已保存。')).toBeVisible()

    await page.getByRole('button', { name: 'AI 家园', exact: true }).click()
    await page.getByRole('button', { name: 'AI 性格', exact: true }).click()
    await page.getByRole('button', { name: '新增性格' }).click()
    await page.getByLabel('性格名称').fill('简洁伙伴')
    await page.getByLabel('性格提示词').fill('回答保持短句。')
    await page.getByRole('button', { name: '保存', exact: true }).click()
    await page.getByRole('button', { name: '用于新对话' }).click()
    await expect(page.getByText('已启用', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: '陪我聊聊', exact: true }).click()

    const zip = new JSZip()
    zip.file('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
    zip.file('_rels/.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>')
    zip.file('word/document.xml', '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>WORD_MARKER</w:t></w:r></w:p></w:body></w:document>')
    await page.locator('input[type=file]').setInputFiles([
      { name: 'sample.pdf', mimeType: 'application/pdf', buffer: Buffer.from(samplePdf()) },
      { name: 'sample.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: await zip.generateAsync({ type: 'nodebuffer' }) },
    ])
    await expect(page.getByText('sample.pdf', { exact: true })).toBeVisible({ timeout: 15000 })
    await expect(page.getByText('sample.docx', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: '发送消息', exact: true }).click()
    await expect(page.getByText('内容已收到。', { exact: true })).toBeVisible()
    assert.match(delivered[0].messages[0].content, /回答保持短句/)
    assert.match(delivered[0].messages.at(-1).content, /PDF_MARKER/)
    assert.match(delivered[0].messages.at(-1).content, /WORD_MARKER/)

    const png = await page.evaluate(() => {
      const canvas = document.createElement('canvas')
      canvas.width = 4; canvas.height = 4
      return canvas.toDataURL().split(',')[1]
    })
    await page.locator('input[type=file]').setInputFiles({ name: 'example.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
    await expect(page.getByText('example.png', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: '发送消息', exact: true }).click()
    await expect(page.getByText('内容已收到。', { exact: true })).toHaveCount(2)
    assert.match(delivered[1].messages.at(-1).content.find(part => part.type === 'image_url').image_url.url, /^data:image\/jpeg;base64,/)

    const send = async content => {
      await page.getByLabel('发送给 Life OS 的消息').fill(content)
      await page.getByRole('button', { name: '发送消息', exact: true }).click()
    }
    await send('可以送我一个戒指吗')
    await expect(page.getByRole('img', { name: '开心' })).toBeVisible()
    await page.getByRole('button', { name: '拆开礼物' }).click()
    await expect(page.getByRole('dialog', { name: '收到的礼物' }).getByRole('heading', { name: '戒指' })).toBeVisible()
    if (process.env.LIFEOS_GIFT_SCREENSHOT) await page.screenshot({ path: process.env.LIFEOS_GIFT_SCREENSHOT, animations: 'disabled' })
    await page.getByRole('button', { name: '合上礼物' }).click()

    page.once('dialog', dialog => dialog.accept())
    await send('请给 AI 家园写一条日记。')
    await expect(page.getByText('内容已收到。', { exact: true })).toHaveCount(3)
    page.once('dialog', dialog => dialog.accept())
    await send('请选一首歌加入我们的共同歌单。')
    await expect(page.getByText('内容已收到。', { exact: true })).toHaveCount(4)
    await page.getByRole('button', { name: 'AI 家园', exact: true }).click()
    await page.getByRole('button', { name: 'AI 日记', exact: true }).click()
    await expect(page.getByRole('heading', { name: '今天的星星' })).toBeVisible()
    await page.getByRole('button', { name: '共同歌单', exact: true }).click()
    await expect(page.getByRole('heading', { name: '夜晚的歌' })).toBeVisible()
    await page.getByRole('button', { name: '加入一首歌' }).click()
    await page.getByLabel('歌名').fill('我的歌')
    await page.getByRole('button', { name: '保存', exact: true }).click()
    await expect(page.getByRole('heading', { name: '我的歌' })).toBeVisible()

    await instance.close()
    instance = await launch()
    page = await instance.firstWindow()
    await expect(page.getByRole('button', { name: '拆开礼物' })).toBeVisible()
    await expect(page.getByText('example.png', { exact: true })).toBeVisible()
    await expect(page.getByText('简洁伙伴', { exact: true })).toBeVisible()
  } finally {
    await instance?.close()
    await new Promise(resolve => server.close(resolve))
    await rm(directory, { recursive: true, force: true, maxRetries: 5 })
  }
})
