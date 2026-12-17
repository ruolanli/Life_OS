import { checkedLink } from './boards.mjs'

function field(value, limit, required = false) {
  const result = typeof value === 'string' ? value.trim() : ''
  if (result.length > limit || (required && !result)) throw new Error('请检查必填项和文字长度。')
  return result
}

export function createCompanionStore(db, transaction) {
  const list = () => db.prepare('SELECT * FROM companion_items ORDER BY id DESC').all()
  const active = () => db.prepare('SELECT id,title,body FROM companion_items WHERE active=1').get() ?? null
  function save(input) {
    const { id, kind, author } = input
    if (!['persona', 'diary', 'post', 'song'].includes(kind) || !['user', 'assistant'].includes(author) || (kind === 'persona' && author !== 'user')) throw new Error('条目类型无效。')
    const title = field(input.title, 100, true)
    const body = field(input.body, kind === 'persona' ? 6000 : 2500, ['persona', 'diary', 'post'].includes(kind))
    const artist = kind === 'song' ? field(input.artist, 150) : ''
    const url = kind === 'song' && typeof input.url === 'string' && input.url.trim() ? checkedLink(input.url.trim()) : ''
    if (id == null) return db.prepare('INSERT INTO companion_items(kind,title,body,artist,url,author) VALUES(?,?,?,?,?,?) RETURNING *').get(kind, title, body, artist, url, author)
    const result = db.prepare('UPDATE companion_items SET title=?, body=?, artist=?, url=? WHERE id=? AND kind=? AND author=? RETURNING *').get(title, body, artist, url, id, kind, author)
    if (!result) throw new Error('这条记录已不存在。')
    return result
  }
  function setActive(id) {
    return transaction(() => {
      db.prepare('UPDATE companion_items SET active=0 WHERE active=1').run()
      if (id != null && !db.prepare("UPDATE companion_items SET active=1 WHERE id=? AND kind='persona'").run(id).changes) throw new Error('找不到这个性格。')
      return true
    })
  }
  return { list, active, save, setActive, remove: id => db.prepare('DELETE FROM companion_items WHERE id=?').run(id).changes > 0 }
}
