import { randomUUID } from 'node:crypto'

export const attachmentTypes = ['pdf', 'docx', 'doc', 'xlsx', 'pptx', 'txt', 'md', 'png', 'jpg', 'jpeg']
export const maxAttachmentSize = 12 * 1024 * 1024
const attachmentBudget = 48 * 1024 * 1024
const blockKinds = ['note', 'table', 'links', 'files', 'progress']
const localDate = () => new Intl.DateTimeFormat('sv-SE').format(new Date())

function text(value, limit, label, required = false) {
  if (typeof value !== 'string' || value.length > limit || (required && !value.trim())) throw new Error(`${label}无效或过长。`)
  return value.trim()
}

function boardBlock(input) {
  if (!blockKinds.includes(input?.kind) || !['left', 'right'].includes(input.column)) throw new Error('版面包含不支持的组件或栏位。')
  const block = { id: input.id, kind: input.kind, title: text(input.title, 60, '组件标题', true), column: input.column }
  if (input.kind === 'table') {
    const columns = input.columns ?? ['名称']
    if (!Array.isArray(columns) || !columns.length || columns.length > 4) throw new Error('表格需要 1 至 4 列。')
    block.columns = columns.map(label => text(label, 24, '列名', true))
    if (input.hiddenColumns !== undefined) {
      if (!Array.isArray(input.hiddenColumns) || input.hiddenColumns.some(index => !Number.isSafeInteger(index) || index < 0 || index >= columns.length)) throw new Error('隐藏的列无效。')
      block.hiddenColumns = [...new Set(input.hiddenColumns)].sort((a, b) => a - b)
      if (block.hiddenColumns.length === columns.length) throw new Error('表格至少需要保留一列。')
    }
    block.todayOnly = input.todayOnly === true
  }
  return block
}

function attachmentName(name) {
  const clean = text(name, 255, '文件名', true)
  if (/[\\/:*?"<>|\x00-\x1f]/.test(clean) || !attachmentTypes.includes(clean.split('.').at(-1)?.toLowerCase())) {
    throw new Error('请选择支持的 PDF、Word、表格、文本或图片文件。')
  }
  return clean
}

export function checkedLink(input) {
  let url
  try { url = new URL(text(input, 2048, '链接', true)) } catch { throw new Error('请输入有效的网页链接。') }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw new Error('仅支持 HTTP 或 HTTPS 网页链接。')
  return url.href
}

function entryFields(block, fields, requireFirst = true) {
  if (!Array.isArray(fields)) throw new Error('记录格式无效。')
  if (block.kind === 'note' && fields.length === 1) return [text(fields[0], 30_000, '笔记', true)]
  if (block.kind === 'links' && fields.length === 2) return [text(fields[0], 160, '链接标题', true), checkedLink(fields[1])]
  if (block.kind === 'table' && fields.length === block.columns.length) {
    const first = block.columns.findIndex((_, index) => !block.hiddenColumns?.includes(index))
    return fields.map((field, index) => text(field, 2000, '表格内容', requireFirst && index === first))
  }
  throw new Error('记录与组件不匹配。')
}

function validBlocks(blocks) {
  if (!Array.isArray(blocks) || !blocks.length || blocks.length > 12 || new Set(blocks.map(block => block?.id)).size !== blocks.length) {
    throw new Error('一个版面需要 1 至 12 个不同的组件。')
  }
  return blocks.map(block => {
    if (typeof block?.id !== 'string' || !/^[a-f0-9-]{36}$/.test(block.id)) throw new Error('组件编号无效。')
    return boardBlock(block)
  })
}

export function validateBoardBackup(tables) {
  const boards = new Map(tables.boards.map(board => [board.id, validBlocks(JSON.parse(board.blocks))]))
  function blockFor(item) {
    const block = boards.get(item.board_id)?.find(block => block.id === item.block_id)
    if (!block) throw new Error('备份中有记录找不到所属组件。')
    return block
  }
  let bytes = 0
  for (const entry of tables.board_entries) {
    entryFields(blockFor(entry), JSON.parse(entry.fields), false)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(entry.entry_date)) throw new Error('版面记录日期无效。')
  }
  for (const file of tables.board_attachments) {
    if (blockFor(file).kind !== 'files') throw new Error('备份中的附件组件无效。')
    attachmentName(file.name)
    bytes += file.size
    if (!Number.isInteger(file.size) || file.size < 1 || file.size > maxAttachmentSize || bytes > attachmentBudget ||
      typeof file.encoded !== 'string' || file.encoded.length !== 4 * Math.ceil(file.size / 3) ||
      Buffer.from(file.encoded, 'base64').toString('base64') !== file.encoded || Buffer.from(file.encoded, 'base64').length !== file.size) {
      throw new Error('备份中的附件无效或超过容量上限。')
    }
  }
}

export function createBoardStore(db, transaction) {
  const decode = row => ({ ...row, blocks: JSON.parse(row.blocks) })
  const header = id => {
    const row = db.prepare('SELECT * FROM boards WHERE id = ? AND archived_at IS NULL').get(id)
    if (!row) throw new Error('找不到这个版面。')
    return decode(row)
  }
  const plans = () => db.prepare('SELECT id, name FROM projects ORDER BY created_at DESC, id DESC').all()
  const progress = id => id == null ? null : db.prepare(`SELECT p.id, p.name, count(t.id) AS total,
    count(CASE WHEN t.status = 'done' THEN 1 END) AS done, coalesce(round(avg(t.progress)), 0) AS percent
    FROM projects p LEFT JOIN tasks t ON t.project_id = p.id WHERE p.id = ? GROUP BY p.id`).get(id) ?? null
  const list = (archived = false) => db.prepare(`SELECT * FROM boards WHERE archived_at IS ${archived ? 'NOT NULL' : 'NULL'} ORDER BY updated_at DESC, id DESC`).all().map(decode)
  const files = (id) => db.prepare('SELECT id, block_id, name, size FROM board_attachments WHERE board_id = ? ORDER BY id DESC').all(id)
  const read = id => {
    const board = header(id)
    const entries = db.prepare('SELECT id, block_id, fields, entry_date FROM board_entries WHERE board_id = ? ORDER BY id DESC').all(id)
      .map(entry => ({ ...entry, fields: JSON.parse(entry.fields) }))
    return { ...board, entries, files: files(id), progress: progress(board.project_id) }
  }
  const verifyPlan = id => {
    if (id == null) return null
    if (!Number.isSafeInteger(id) || !db.prepare('SELECT 1 FROM projects WHERE id = ?').get(id)) throw new Error('关联的计划已不存在，请重新选择。')
    return id
  }
  function draft(input) {
    const current = input.boardId == null ? null : header(input.boardId)
    if (!['single', 'split'].includes(input.layout) || !Array.isArray(input.blocks)) throw new Error('版面布局无效。')
    const seen = new Set()
    const blocks = input.blocks.map(item => {
      if (item?.id == null) return boardBlock({ ...item, id: randomUUID() })
      const existing = current?.blocks.find(block => block.id === item.id)
      if (!existing || seen.has(existing.id)) throw new Error('草稿引用了无效或重复的组件。')
      seen.add(existing.id)
      const next = { ...existing, title: item.title ?? existing.title, column: item.column ?? existing.column }
      if (existing.kind === 'table' && (item.columns !== undefined || item.hideColumns !== undefined)) {
        const matches = names => Array.isArray(names) && names.every(name => typeof name === 'string' && existing.columns.includes(name.trim()))
        if (item.columns !== undefined && !matches(item.columns)) throw new Error('现有表格请选择要保留的原列名。')
        if (item.hideColumns !== undefined && !matches(item.hideColumns)) throw new Error('要隐藏的列不存在。')
        const keep = item.columns?.map(name => name.trim())
        const hide = item.hideColumns?.map(name => name.trim())
        next.hiddenColumns = existing.columns.flatMap((name, index) => (keep ? !keep.includes(name) : existing.hiddenColumns?.includes(index)) || hide?.includes(name) ? [index] : [])
      }
      return boardBlock(next)
    })
    for (const existing of current?.blocks ?? []) if (!seen.has(existing.id)) blocks.push(existing)
    const projectId = input.projectId === undefined ? current?.project_id ?? null : verifyPlan(input.projectId)
    if (projectId != null && !blocks.some(block => block.kind === 'progress')) {
      blocks.push({ id: randomUUID(), kind: 'progress', title: '计划进度', column: input.layout === 'split' ? 'right' : 'left' })
    }
    if (!blocks.length) blocks.push({ id: randomUUID(), kind: 'note', title: '笔记', column: 'left' })
    return {
      boardId: current?.id ?? null, revision: current?.revision ?? null, title: text(input.title, 80, '版面名称', true),
      description: text(input.description ?? current?.description ?? '', 400, '版面说明'),
      layout: input.layout, blocks: validBlocks(blocks), projectId,
    }
  }

  function save(input) {
    return transaction(() => {
      const blocks = validBlocks(input.blocks)
      const projectId = verifyPlan(input.projectId)
      if (projectId != null && !blocks.some(block => block.kind === 'progress')) {
        blocks.push({ id: randomUUID(), kind: 'progress', title: '计划进度', column: input.layout === 'split' ? 'right' : 'left' })
        validBlocks(blocks)
      }
      const values = [text(input.title, 80, '版面名称', true), text(input.description, 400, '版面说明'), input.layout, JSON.stringify(blocks), projectId]
      if (input.boardId == null) return db.prepare('INSERT INTO boards(title,description,layout,blocks,project_id) VALUES(?,?,?,?,?) RETURNING id').get(...values).id
      const current = header(input.boardId)
      if (current.revision !== input.revision) throw new Error('版面已更新，请重新生成草稿。')
      if (current.blocks.some(old => !blocks.some(block => block.id === old.id && block.kind === old.kind && JSON.stringify(block.columns) === JSON.stringify(old.columns)))) {
        throw new Error('调整版面时需要保留已有组件和表格字段。')
      }
      db.prepare("UPDATE boards SET title=?,description=?,layout=?,blocks=?,project_id=?,revision=revision+1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").run(...values, current.id)
      return current.id
    })
  }

  function setPlan(id, projectId) {
    const board = header(id)
    save({ ...board, boardId: id, projectId })
    return read(id)
  }

  function requireBlock(boardId, blockId, kind) {
    const block = header(boardId).blocks.find(block => block.id === blockId)
    if (!block || (kind && block.kind !== kind)) throw new Error('找不到适用的版面组件。')
    return block
  }

  function putEntry(boardId, blockId, fields, id) {
    const block = requireBlock(boardId, blockId)
    if (id == null) return db.prepare('INSERT INTO board_entries(board_id,block_id,fields,entry_date) VALUES(?,?,?,?) RETURNING id').get(boardId, blockId, JSON.stringify(entryFields(block, fields)), localDate()).id
    const old = db.prepare('SELECT fields FROM board_entries WHERE id=? AND board_id=? AND block_id=?').get(id, boardId, blockId)
    if (!old) throw new Error('这条记录已不存在。')
    const oldFields = JSON.parse(old.fields)
    const updated = entryFields(block, fields).map((field, index) => block.hiddenColumns?.includes(index) ? oldFields[index] : field)
    const serialized = JSON.stringify(updated)
    const result = db.prepare('UPDATE board_entries SET fields=? WHERE id=? AND board_id=? AND block_id=?').run(serialized, id, boardId, blockId)
    if (!result.changes) throw new Error('这条记录已不存在。')
    return id
  }

  function addFiles(boardId, blockId, inputs) {
    requireBlock(boardId, blockId, 'files')
    return transaction(() => {
      const total = db.prepare('SELECT coalesce(sum(size),0) AS total FROM board_attachments').get().total
      if (total + inputs.reduce((sum, file) => sum + file.bytes.length, 0) > attachmentBudget) throw new Error('本机版面附件总容量上限为 48 MB。')
      const add = db.prepare('INSERT INTO board_attachments(board_id,block_id,name,size,encoded) VALUES(?,?,?,?,?)')
      for (const { name, bytes } of inputs) {
        if (!bytes.length || bytes.length > maxAttachmentSize) throw new Error('每个附件限 12 MB，文件不能为空。')
        add.run(boardId, blockId, attachmentName(name), bytes.length, bytes.toString('base64'))
      }
      return files(boardId)
    })
  }
  const file = (boardId, id) => {
    const row = db.prepare('SELECT name,encoded FROM board_attachments WHERE board_id=? AND id=?').get(boardId, id)
    if (!row) throw new Error('附件已不存在。')
    return { name: attachmentName(row.name), bytes: Buffer.from(row.encoded, 'base64') }
  }
  const remove = (boardId, id, attachment = false) => db.prepare(`DELETE FROM ${attachment ? 'board_attachments' : 'board_entries'} WHERE board_id=? AND id=?`).run(boardId, id).changes > 0
  const setArchived = (id, revision, archived) => {
    const state = archived ? "strftime('%Y-%m-%dT%H:%M:%fZ','now')" : 'NULL'
    const result = db.prepare(`UPDATE boards SET archived_at=${state},revision=revision+1 WHERE id=? AND revision=? AND archived_at IS ${archived ? 'NULL' : 'NOT NULL'}`).run(id, revision)
    if (!result.changes) throw new Error('版面已经变化，请刷新后重试。')
    return true
  }
  function addRows(boardId, blockId, rows) {
    const block = requireBlock(boardId, blockId, 'table')
    const visible = block.columns.filter((_, index) => !block.hiddenColumns?.includes(index)).length
    if (!Array.isArray(rows) || rows.length < 1 || rows.length > 100) throw new Error('每次可添加 1 至 100 条记录。')
    const serialized = rows.map(row => {
      if (!Array.isArray(row) || row.length < 1 || row.length > visible) throw new Error('有记录与表格显示的列不匹配。')
      let index = 0
      const fields = block.columns.map((_, position) => block.hiddenColumns?.includes(position) ? '' : row[index++] ?? '')
      return JSON.stringify(entryFields(block, fields))
    })
    return transaction(() => {
      const statement = db.prepare('INSERT INTO board_entries(board_id,block_id,fields,entry_date) VALUES(?,?,?,?)')
      const day = localDate()
      for (const fields of serialized) statement.run(boardId, blockId, fields, day)
      return serialized.length
    })
  }
  return { list, read, plans, draft, save, setPlan, putEntry, addFiles, file, remove, setArchived, addRows }
}
