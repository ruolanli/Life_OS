import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { createBoardStore, validateBoardBackup } from './boards.mjs'
import { createCompanionStore } from './companion.mjs'

const schema = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8')
const tables = [
  'personal_info', 'chat_sessions', 'chat_history', 'ledgers', 'transactions',
  'pomodoro_sessions', 'projects', 'tasks', 'task_logs', 'diary_entries',
  'profile_sections', 'profile_fields', 'profile_history',
]
const comparisons = new Map([['eq', '='], ['gt', '>'], ['gte', '>='], ['lt', '<'], ['lte', '<=']])
const boardTables = ['boards', 'board_entries', 'board_attachments']
const backupTables = [...tables, ...boardTables, 'companion_items']

function value(input) {
  if (input === null || typeof input === 'string' || Number.isFinite(input)) return input
  throw new Error('记录包含不支持的值。')
}

export function openWorkspace(path) {
  const db = new DatabaseSync(path, { enableForeignKeyConstraints: true })
  const transaction = (fn) => {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = fn()
      db.exec('COMMIT')
      return result
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }
  const { user_version: version } = db.prepare('PRAGMA user_version').get()
  if (version < 0 || version > 3) throw new Error('此数据库需要更新版本的 Life OS。')
  if (version < 3) transaction(() => db.exec(`${schema}
    ${version === 0 ? "INSERT OR IGNORE INTO personal_info(id) VALUES(1); INSERT OR IGNORE INTO profile_sections(id,name,icon) VALUES(1,'身材数据','📊'),(2,'基本信息','👤');" : ''}
    ALTER TABLE boards ADD COLUMN archived_at TEXT;
    ALTER TABLE chat_history ADD COLUMN metadata TEXT CHECK (metadata IS NULL OR json_valid(metadata));
    ALTER TABLE chat_sessions ADD COLUMN persona_name TEXT;
    ALTER TABLE chat_sessions ADD COLUMN persona_prompt TEXT;
    PRAGMA user_version = 3;`))

  const columns = new Map(backupTables.map(table => [table, new Set(db.prepare(`PRAGMA table_info(${table})`).all().map(row => row.name))]))
  const column = (table, name) => {
    if (!columns.get(table)?.has(name)) throw new Error('无效的数据字段。')
    return `"${name}"`
  }
  const entries = (table, row) => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) throw new Error('无效的数据记录。')
    return Object.entries(row).map(([key, input]) => [column(table, key), value(input)])
  }
  const insert = (table, data, returning = '', conflict) => {
    const fields = entries(table, data)
    if (!fields.length) throw new Error('记录不能为空。')
    const keys = fields.map(([key]) => key)
    const updates = keys.filter(key => key !== conflict).map(key => `${key} = excluded.${key}`)
    const upsert = conflict ? ` ON CONFLICT (${conflict}) DO UPDATE SET ${updates.length ? updates.join(', ') : `${conflict} = excluded.${conflict}`}` : ''
    const statement = db.prepare(`INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})${upsert}${returning}`)
    const args = fields.map(([, input]) => input)
    return returning ? statement.all(...args) : statement.run(...args)
  }

  function query({ table, action, selection, row, conflict, filters, orders, limit, offset, cardinality }) {
    if (!tables.includes(table)) throw new Error('无效的数据表。')
    const projectName = table === 'tasks' && action === 'select' && selection === 'id, title, projects(name)'
    const fields = projectName
      ? "id, title, (SELECT json_object('name',name) FROM projects WHERE projects.id = tasks.project_id) AS projects"
      : selection === '*' ? '*' : selection?.split(',').map(name => column(table, name.trim())).join(', ')
    const returning = fields ? ` RETURNING ${fields}` : ''
    const params = []
    const clauses = filters.map(({ field, operator, input }) => {
      const key = column(table, field)
      if (operator === 'in') {
        if (!Array.isArray(input)) throw new Error('无效的筛选列表。')
        params.push(...input.map(value))
        return input.length ? `${key} IN (${input.map(() => '?').join(', ')})` : '0'
      }
      const comparison = comparisons.get(operator)
      if (!comparison) throw new Error('无效的筛选条件。')
      params.push(value(input))
      return `${key} ${comparison} ?`
    })
    const where = clauses.length ? ` WHERE ${clauses.join(' AND ')}` : ''
    let rows
    if (action === 'select') {
      const order = orders.map(({ field, ascending }) => `${column(table, field)} ${ascending ? 'ASC' : 'DESC'}`)
      if (!Number.isSafeInteger(limit) || limit < -1 || !Number.isSafeInteger(offset) || offset < 0) throw new Error('无效的分页范围。')
      rows = db.prepare(`SELECT ${fields || '*'} FROM ${table}${where}${order.length ? ` ORDER BY ${order.join(', ')}` : ''} LIMIT ? OFFSET ?`).all(...params, limit, offset)
      if (projectName) rows = rows.map(item => ({ ...item, projects: JSON.parse(item.projects) }))
    } else if (action === 'insert' || action === 'upsert') {
      rows = insert(table, row, returning, action === 'upsert' ? column(table, conflict || 'id') : undefined)
    } else if ((action === 'update' || action === 'delete') && clauses.length) {
      const updates = action === 'update' ? entries(table, row) : []
      if (action === 'update' && !updates.length) throw new Error('没有需要更新的字段。')
      const write = action === 'delete' ? `DELETE FROM ${table}` : `UPDATE ${table} SET ${updates.map(([key]) => `${key} = ?`).join(', ')}`
      const statement = db.prepare(`${write}${where}${returning}`)
      const args = [...updates.map(([, input]) => input), ...params]
      rows = returning ? statement.all(...args) : statement.run(...args)
    } else throw new Error('无效的数据操作。')
    if (cardinality === 'single' || cardinality === 'maybe') {
      if (rows.length === 1) return rows[0]
      if (cardinality === 'maybe' && rows.length === 0) return null
      throw new Error('未找到唯一的记录。')
    }
    return Array.isArray(rows) ? rows : null
  }

  function replaceTurn({ p_session_id: session, p_message_id: id, p_content: content, p_reply: reply, p_metadata: metadata = null }) {
    return transaction(() => {
      const record = db.prepare("SELECT id FROM chat_history WHERE id = ? AND session_id = ? AND role = 'user'").get(id, session)
      if (!record || !content?.trim() || !reply?.trim()) throw new Error('无法替换此对话消息。')
      db.prepare('UPDATE chat_history SET content = ? WHERE id = ?').run(content, id)
      db.prepare('DELETE FROM chat_history WHERE session_id = ? AND id > ?').run(session, id)
      return db.prepare("INSERT INTO chat_history(session_id,role,content,metadata) VALUES(?,'assistant',?,?) RETURNING *").all(session, reply, metadata)
    })
  }

  function exportBackup() {
    return { format: 'life-os', version: 3, tables: Object.fromEntries(backupTables.map(table => [table, db.prepare(`SELECT * FROM ${table} ORDER BY id`).all()])) }
  }

  function restoreBackup(backup) {
    const sourceTables = backup?.version === 1 ? tables : backup?.version === 2 ? [...tables, ...boardTables] : backupTables
    if (backup?.format !== 'life-os' || ![1, 2, 3].includes(backup.version) || !sourceTables.every(table => Array.isArray(backup.tables?.[table]))) {
      throw new Error('请选择有效的 Life OS 备份。')
    }
    if (backup.version >= 2) validateBoardBackup(backup.tables)
    transaction(() => {
      for (const table of [...backupTables].reverse()) db.exec(`DELETE FROM ${table}`)
      for (const table of sourceTables) {
        for (const row of backup.tables[table]) insert(table, row)
      }
      db.exec('INSERT OR IGNORE INTO personal_info(id) VALUES(1)')
    })
  }

  return { query, boards: createBoardStore(db, transaction), companion: createCompanionStore(db, transaction), replaceTurn, exportBackup, restoreBackup, close: () => db.close() }
}
