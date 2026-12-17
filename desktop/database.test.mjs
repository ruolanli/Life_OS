import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { openWorkspace } from './database.mjs'

const eq = (field, input) => ({ field, input, operator: 'eq' })
function query(workspace, table, action, options = {}) {
  return workspace.query({ table, action, filters: [], orders: [], limit: -1, offset: 0, ...options })
}
const add = (db, table, row) => query(db, table, 'insert', { row, selection: '*', cardinality: 'single' })

test('workspace persists across launches and restores all records in one transaction', () => {
  const directory = mkdtempSync(join(tmpdir(), 'lifeos-db-'))
  const file = join(directory, 'workspace.sqlite')
  let db = openWorkspace(file)
  try {
    const project = add(db, 'projects', { name: '论文' })
    const task = add(db, 'tasks', { project_id: project.id, title: '初稿' })
    add(db, 'diary_entries', { content: '本地日记' })
    const ledger = add(db, 'ledgers', { name: '生活' })
    add(db, 'transactions', { ledger_id: ledger.id, amount: 12.34, type: 'expense' })
    const backup = JSON.parse(JSON.stringify(db.exportBackup()))
    db.close()
    db = openWorkspace(file)
    const result = query(db, 'tasks', 'select', { selection: 'id, title, projects(name)', filters: [eq('id', task.id)], cardinality: 'single' })
    assert.deepEqual(result, { id: task.id, title: '初稿', projects: { name: '论文' } })
    query(db, 'projects', 'delete', { filters: [eq('id', project.id)] })
    assert.equal(query(db, 'tasks', 'select').length, 0)
    db.restoreBackup(backup)
    assert.deepEqual(JSON.parse(JSON.stringify(db.exportBackup())), backup)
    const broken = structuredClone(backup)
    broken.tables.tasks[0].project_id = 9999
    assert.throws(() => db.restoreBackup(broken), /FOREIGN KEY/)
    assert.deepEqual(JSON.parse(JSON.stringify(db.exportBackup())), backup)
  } finally {
    db.close()
    unlinkSync(file)
    rmdirSync(directory)
  }
})

test('chat replacement is scoped to the session and a focus retry does not duplicate data', () => {
  const db = openWorkspace(':memory:')
  try {
    const first = add(db, 'chat_sessions', { title: '修改' })
    const second = add(db, 'chat_sessions', { title: '保留' })
    const message = add(db, 'chat_history', { session_id: first.id, role: 'user', content: '原句' })
    add(db, 'chat_history', { session_id: first.id, role: 'assistant', content: '原回复' })
    add(db, 'chat_history', { session_id: second.id, role: 'user', content: '另一个消息' })
    db.replaceTurn({ p_session_id: first.id, p_message_id: message.id, p_content: '新句', p_reply: '新回复' })
    assert.deepEqual(query(db, 'chat_history', 'select', { orders: [{ field: 'id', ascending: true }] }).map(row => row.content), ['新句', '另一个消息', '新回复'])
    for (let attempt = 0; attempt < 2; attempt++) {
      query(db, 'pomodoro_sessions', 'upsert', { row: { client_id: 'same-session', task_name: '专注', duration_minutes: 25 }, conflict: 'client_id' })
    }
    assert.equal(query(db, 'pomodoro_sessions', 'select').length, 1)
    assert.throws(() => query(db, 'projects', 'delete'), /无效的数据操作/)
    assert.throws(() => query(db, 'projects', 'select', { selection: 'id; DELETE FROM projects' }), /无效的数据字段/)
  } finally { db.close() }
})

test('board edits preserve recorded content, reflect project changes, and restore local files', () => {
  const db = openWorkspace(':memory:')
  try {
    const project = add(db, 'projects', { name: '雅思' })
    const task = add(db, 'tasks', { project_id: project.id, title: '做听力真题' })
    const draft = db.boards.draft({ title: '雅思备考', layout: 'split', projectId: project.id, blocks: [
      { kind: 'table', title: '今天的生词', column: 'left', columns: ['单词', '释义'], todayOnly: true },
      { kind: 'files', title: '真题资料', column: 'right' },
    ] })
    assert.equal(db.boards.list().length, 0)
    const id = db.boards.save(draft)
    const [words, studyFiles] = draft.blocks
    db.boards.putEntry(id, words.id, ['meticulous', '一丝不苟的'])
    const [file] = db.boards.addFiles(id, studyFiles.id, [{ name: '听力.pdf', bytes: Buffer.from('%PDF-1.4 test') }])
    const revised = db.boards.draft({ boardId: id, title: '雅思学习手账', layout: 'single', blocks: [
      { id: words.id, title: '单词积累', column: 'left' }, { kind: 'links', title: '真题链接', column: 'right' },
    ] })
    assert.equal(db.boards.save(revised), id)
    assert.throws(() => db.boards.save(revised), /已更新/)
    assert.equal(db.boards.read(id).entries[0].fields[0], 'meticulous')
    assert.equal(db.boards.read(id).files[0].name, '听力.pdf')
    query(db, 'tasks', 'update', { row: { progress: 100, status: 'done' }, filters: [eq('id', task.id)] })
    assert.equal(db.boards.read(id).progress.percent, 100)
    const snapshot = JSON.parse(JSON.stringify(db.exportBackup()))
    db.boards.remove(id, file.id, true)
    db.restoreBackup(snapshot)
    assert.equal(db.boards.file(id, file.id).bytes.toString(), '%PDF-1.4 test')
    assert.throws(() => db.boards.addFiles(id, studyFiles.id, [{ name: 'fake.exe', bytes: Buffer.from('not a document') }]), /支持的/)
    const legacy = structuredClone(snapshot)
    legacy.version = 1
    delete legacy.tables.boards
    delete legacy.tables.board_entries
    delete legacy.tables.board_attachments
    db.restoreBackup(legacy)
    assert.equal(db.boards.list().length, 0)
    assert.equal(query(db, 'projects', 'select').length, 1)
  } finally { db.close() }
})

test('hiding and restoring board columns preserves their values and even archived boards can be restored', () => {
  const db = openWorkspace(':memory:')
  try {
    const boardId = db.boards.save(db.boards.draft({ title: 'ROS 学习', layout: 'single', blocks: [
      { kind: 'table', title: '知识点记录', column: 'left', columns: ['知识点', '要点说明', '标签', '掌握程度'] },
    ] }))
    const block = db.boards.read(boardId).blocks[0]
    const row = db.boards.putEntry(boardId, block.id, ['节点', '运行单元', '基础', '熟悉'])
    const compact = db.boards.draft({ boardId, title: 'ROS 学习', layout: 'single', blocks: [{ id: block.id, hideColumns: ['标签', '掌握程度'] }] })
    assert.deepEqual(compact.blocks[0].hiddenColumns, [2, 3])
    db.boards.save(compact)
    db.boards.putEntry(boardId, block.id, ['节点', '进程中的功能单元', '', ''], row)
    assert.deepEqual(db.boards.read(boardId).entries[0].fields, ['节点', '进程中的功能单元', '基础', '熟悉'])
    assert.throws(() => db.boards.addRows(boardId, block.id, [['节点服务'], ['', '空名称']]), /表格内容/)
    assert.equal(db.boards.read(boardId).entries.length, 1)
    assert.equal(db.boards.addRows(boardId, block.id, [['话题', '异步消息'], ['服务']]), 2)
    assert.deepEqual(db.boards.read(boardId).entries[0].fields, ['服务', '', '', ''])
    const restored = db.boards.draft({ boardId, title: 'ROS 学习', layout: 'single', blocks: [{ id: block.id, columns: block.columns }] })
    db.boards.save(restored)
    assert.deepEqual(db.boards.read(boardId).blocks[0].hiddenColumns, [])
    db.boards.setArchived(boardId, db.boards.read(boardId).revision, true)
    assert.equal(db.boards.list().length, 0)
    db.boards.setArchived(boardId, db.boards.list(true)[0].revision, false)
    assert.equal(db.boards.read(boardId).entries.find(entry => entry.id === row).fields[2], '基础')
  } finally { db.close() }
})

test('version 2 databases retain their existing boards and messages on upgrade', () => {
  const directory = mkdtempSync(join(tmpdir(), 'lifeos-v2-'))
  const path = join(directory, 'old.sqlite')
  const old = new DatabaseSync(path)
  const schema = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8').split('CREATE TABLE IF NOT EXISTS companion_items')[0]
  try {
    old.exec(`${schema}\nPRAGMA user_version=2;`)
    old.prepare("INSERT INTO boards(id,title,description,layout,blocks) VALUES(2,'ROS 学习','','single',?)")
      .run(JSON.stringify([{ id: '00000000-0000-4000-8000-000000000001', title: '知识点', kind: 'table', column: 'left', columns: ['知识点', '标签'] }]))
    old.exec("INSERT INTO chat_sessions(id,title,personality) VALUES(1,'旧聊天','butler'); INSERT INTO chat_history(session_id,role,content) VALUES(1,'user','你好');")
  } finally { old.close() }
  let upgraded
  try {
    upgraded = openWorkspace(path)
    assert.deepEqual(upgraded.boards.read(2).blocks[0].columns, ['知识点', '标签'])
    assert.equal(query(upgraded, 'chat_sessions', 'select')[0].personality, 'butler')
    assert.equal(query(upgraded, 'chat_history', 'select')[0].content, '你好')
    assert.equal(upgraded.companion.active(), null)
  } finally {
    upgraded?.close()
    unlinkSync(path)
    rmdirSync(directory)
  }
})
