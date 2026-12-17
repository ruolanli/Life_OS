import { app, BrowserWindow, dialog, ipcMain, net, protocol, safeStorage, shell } from 'electron'
import { mkdtemp, open, readFile, rename, stat, writeFile } from 'node:fs/promises'
import { rmSync } from 'node:fs'
import { basename, extname, isAbsolute, join, relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { openWorkspace } from './database.mjs'
import { attachmentTypes, checkedLink, maxAttachmentSize } from './boards.mjs'

const origin = 'lifeos://workspace'
const home = `${origin}/index.html`
const assets = join(import.meta.dirname, '..', 'dist-desktop')
const csp = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; manifest-src 'self'; connect-src 'self'; base-uri 'none'; frame-src 'none'; form-action 'none'"
protocol.registerSchemesAsPrivileged([{ scheme: 'lifeos', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }])
if (!app.isPackaged && process.env.LIFEOS_USER_DATA_DIR) app.setPath('userData', resolve(process.env.LIFEOS_USER_DATA_DIR))

function registerAssets() {
  protocol.handle('lifeos', async (request) => {
    const url = new URL(request.url)
    if (url.host !== 'workspace' || request.method !== 'GET') return new Response(null, { status: 404 })
    try {
      const file = resolve(assets, `.${decodeURIComponent(url.pathname)}`)
      const location = relative(assets, file)
      if (!location || location.startsWith('..') || isAbsolute(location)) return new Response(null, { status: 404 })
      const response = await net.fetch(pathToFileURL(file).href)
      const headers = new Headers(response.headers)
      headers.set('Content-Security-Policy', csp)
      return new Response(response.body, { status: response.status, headers })
    } catch {
      return new Response(null, { status: 404 })
    }
  })
}

function modelSettings(input) {
  let endpoint
  try { endpoint = new URL(input.endpoint?.trim()) }
  catch { throw new Error('请输入有效的模型 API 地址。') }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname)
  if ((endpoint.protocol !== 'https:' && !(local && endpoint.protocol === 'http:')) || endpoint.username || endpoint.password || endpoint.hash || endpoint.search) {
    throw new Error('请输入 HTTPS API 地址。本机模型可以使用 HTTP。')
  }
  const model = input.model?.trim()
  if (!model || model.length > 200) throw new Error('请输入有效的模型名称。')
  endpoint.pathname = endpoint.pathname.replace(/\/+$/, '')
  if (!endpoint.pathname.endsWith('/chat/completions')) endpoint.pathname = `${endpoint.pathname.replace(/\/$/, '')}/chat/completions`
  return { endpoint: endpoint.href, model }
}

async function start() {
  await app.whenReady()
  const userData = app.getPath('userData')
  const database = openWorkspace(join(userData, 'life-os.sqlite'))
  const modelPath = join(userData, 'model-settings.json')
  let config
  try { config = JSON.parse(await readFile(modelPath, 'utf8')) }
  catch (error) { if (error.code !== 'ENOENT') throw error }

  registerAssets()
  const window = new BrowserWindow({
    title: 'Life OS', width: 1200, height: 820, minWidth: 390, minHeight: 600,
    webPreferences: { preload: join(import.meta.dirname, 'preload.cjs'), sandbox: true, contextIsolation: true },
  })
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', event => event.preventDefault())
  window.webContents.on('will-attach-webview', event => event.preventDefault())
  const trusted = event => event.sender === window.webContents &&
    event.senderFrame === window.webContents.mainFrame && event.senderFrame.url.split('#')[0] === home
  const handle = (channel, callback) => ipcMain.handle(channel, async (event, ...args) => {
    if (!trusted(event)) return { data: null, error: { message: '无法验证应用窗口。' } }
    try { return { data: await callback(...args), error: null } }
    catch (error) { return { data: null, error: { message: error.message || '操作失败，请重试。' } } }
  })

  const activeChats = new Map()
  handle('workspace:query', database.query)
  handle('workspace:replace-turn', database.replaceTurn)
  const boards = database.boards
  handle('boards:list', boards.list)
  handle('boards:read', boards.read)
  handle('boards:plans', boards.plans)
  handle('boards:draft', boards.draft)
  handle('boards:save', boards.save)
  handle('boards:plan', boards.setPlan)
  handle('boards:archive', boards.setArchived)
  handle('boards:entry', boards.putEntry)
  handle('boards:add-rows', boards.addRows)
  handle('boards:remove', boards.remove)
  handle('boards:open-link', url => shell.openExternal(checkedLink(url)))
  for (const [name, callback] of Object.entries(database.companion)) handle(`companion:${name}`, callback)
  const fileFilters = [{ name: '支持的资料文件', extensions: attachmentTypes }]
  handle('boards:attach', async (boardId, blockId, paths) => {
    const selected = paths ?? (await dialog.showOpenDialog(window, { properties: ['openFile', 'multiSelections'], filters: fileFilters })).filePaths
    if (!Array.isArray(selected) || selected.length > 4) throw new Error('一次最多添加 4 个附件。')
    const inputs = []
    for (const path of selected) {
      if (typeof path !== 'string' || !isAbsolute(path)) throw new Error('无法读取所选文件。')
      const source = await open(path, 'r')
      try {
        const { size } = await source.stat().then(stats => {
          if (!stats.isFile()) throw new Error('请选择一个文件。')
          return stats
        })
        if (!size || size > maxAttachmentSize) throw new Error('每个附件限 12 MB，文件不能为空。')
        const buffer = Buffer.alloc(size + 1)
        const { bytesRead } = await source.read(buffer, 0, buffer.length, 0)
        if (bytesRead !== size) throw new Error('所选文件在读取时发生了变化，请重试。')
        inputs.push({ name: basename(path), bytes: buffer.subarray(0, size) })
      } finally { await source.close() }
    }
    return inputs.length ? boards.addFiles(boardId, blockId, inputs) : null
  })
  const previewFolders = new Set()
  handle('boards:open-file', async (boardId, id) => {
    const { bytes, name } = boards.file(boardId, id)
    const folder = await mkdtemp(join(app.getPath('temp'), 'lifeos-attachment-'))
    previewFolders.add(folder)
    const path = join(folder, `附件-${id}${extname(name).toLowerCase()}`)
    await writeFile(path, bytes, { mode: 0o600, flag: 'wx' })
    if (process.platform === 'win32') await writeFile(`${path}:Zone.Identifier`, '[ZoneTransfer]\r\nZoneId=3\r\n')
    const failure = await shell.openPath(path)
    if (failure) throw new Error('无法打开此附件，请检查是否已安装对应应用。')
    return true
  })
  handle('model:get', () => ({ endpoint: config?.endpoint || '', model: config?.model || '', hasKey: Boolean(config?.key) }))
  let savingModel = false
  handle('model:save', async (input) => {
    if (savingModel) throw new Error('正在保存，请稍后重试。')
    savingModel = true
    try {
      const next = modelSettings(input)
      const key = input.apiKey?.trim()
      if (key) {
        if (key.length > 8192 || /[^\x21-\x7e]/.test(key)) throw new Error('API Key 格式无效。')
        if (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text') throw new Error('此设备没有可用的系统密钥服务。')
        if (!safeStorage.isEncryptionAvailable()) throw new Error('系统密钥存储不可用。')
        next.key = safeStorage.encryptString(key).toString('base64')
      } else if (!input.clearKey && config?.endpoint === next.endpoint) next.key = config.key
      await writeFile(`${modelPath}.tmp`, JSON.stringify(next), { mode: 0o600 })
      await rename(`${modelPath}.tmp`, modelPath)
      config = next
      return { endpoint: next.endpoint, model: next.model, hasKey: Boolean(next.key) }
    } finally { savingModel = false }
  })
  handle('model:chat', async (id, body) => {
    if (!config) throw new Error('请先打开设置，配置模型 API。')
    if (activeChats.size || typeof id !== 'string') throw new Error('已有回复正在生成。')
    if (!Array.isArray(body?.messages) || !body.messages.length || !Array.isArray(body.tools)) throw new Error('无效的对话请求。')
    const settings = config
    const payload = JSON.stringify({
      model: settings.model, messages: body.messages, tools: body.tools, stream: false,
      ...(new URL(settings.endpoint).hostname === 'api.deepseek.com' ? { thinking: { type: 'disabled' } } : {}),
    })
    if (Buffer.byteLength(payload) > 2_000_000) throw new Error('对话或附件过大，请减少附件，或新建对话。')
    const headers = { 'Content-Type': 'application/json' }
    if (settings.key) headers.Authorization = `Bearer ${safeStorage.decryptString(Buffer.from(settings.key, 'base64'))}`
    const controller = new AbortController()
    activeChats.set(id, controller)
    try {
      const response = await fetch(settings.endpoint, {
        method: 'POST', headers, body: payload, redirect: 'error',
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(60_000)]),
      })
      if (!response.ok) {
        if (response.status === 401 || response.status === 403) throw new Error('模型 API 拒绝访问，请检查密钥和模型权限。')
        throw new Error(`模型 API 返回 HTTP ${response.status}，请检查地址、模型名或服务状态。`)
      }
      return await response.json()
    } catch (error) {
      if (controller.signal.aborted) throw new Error('已停止生成。')
      if (error.name === 'TimeoutError') throw new Error('模型回复超时，请重试。')
      if (error instanceof TypeError || error instanceof SyntaxError) throw new Error('无法获得模型回复，请检查 API 地址与网络。')
      throw error
    } finally { activeChats.delete(id) }
  })
  ipcMain.on('model:stop', (event, id) => { if (trusted(event)) activeChats.get(id)?.abort() })

  const filters = [{ name: 'Life OS 备份', extensions: ['json'] }]
  handle('workspace:export', async () => {
    const { canceled, filePath } = await dialog.showSaveDialog(window, { defaultPath: 'life-os-backup.json', filters })
    if (canceled || !filePath) return false
    const location = relative(userData, filePath)
    if (!isAbsolute(location) && !location.startsWith('..')) throw new Error('请选择应用数据目录以外的位置。')
    const snapshot = database.exportBackup()
    await writeFile(filePath, JSON.stringify(snapshot, null, 2), { mode: 0o600 })
    return true
  })
  handle('workspace:restore', async () => {
    const { canceled, filePaths: [file] } = await dialog.showOpenDialog(window, { properties: ['openFile'], filters })
    if (canceled || !file) return false
    if ((await stat(file)).size > 100 * 1024 * 1024) throw new Error('备份文件超过 100 MB。')
    let snapshot
    try { snapshot = JSON.parse(await readFile(file, 'utf8')) }
    catch { throw new Error('无法读取备份文件，请选择有效的 JSON 备份。') }
    const confirmation = await dialog.showMessageBox(window, {
      type: 'warning', buttons: ['取消', '替换本机数据'], defaultId: 0, cancelId: 0,
      message: '恢复会替换本机所有生活记录。', detail: '如需保留当前记录，请先导出备份。',
    })
    if (confirmation.response !== 1) return false
    if (activeChats.size) throw new Error('请先结束正在生成的对话，再恢复备份。')
    database.restoreBackup(snapshot)
    return true
  })
  app.on('before-quit', () => {
    for (const controller of activeChats.values()) controller.abort()
    for (const folder of previewFolders) {
      try { rmSync(folder, { recursive: true, force: true }) } catch { /* An external viewer may still have the file open. */ }
    }
    database.close()
  })
  await window.loadURL(home)
}

app.on('window-all-closed', () => app.quit())
if (!app.requestSingleInstanceLock()) app.quit()
else start().catch(error => { dialog.showErrorBox('Life OS 启动失败', error.message); app.quit() })
