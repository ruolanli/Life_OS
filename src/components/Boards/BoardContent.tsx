import { useRef, useState, type FormEvent } from 'react'
import { localDate } from '../../lib/daily-workflows'
import { boardResult, visibleBoardColumns, type BoardBlock, type BoardDetail, type BoardEntry } from '../../lib/boards'
import { desktop } from '../../lib/desktop'

export default function BoardContent({ board, block, refresh }: { board: BoardDetail; block: BoardBlock; refresh: () => Promise<void> }) {
  const [editor, setEditor] = useState<{ id?: number; fields: string[] } | null>(null)
  const [todayOnly, setTodayOnly] = useState(block.todayOnly ?? false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [dragging, setDragging] = useState(false)
  const handling = useRef(false)
  const kinds = block.kind
  const entries = board.entries.filter(entry => entry.block_id === block.id)
  const records = kinds === 'table' && todayOnly ? entries.filter(entry => entry.entry_date === localDate()) : entries
  const files = board.files.filter(file => file.block_id === block.id)
  const labels = kinds === 'note' ? ['笔记内容'] : kinds === 'links' ? ['链接标题', '网址'] : block.columns ?? []
  const fields = kinds === 'table' ? visibleBoardColumns(block) : labels.map((label, index) => ({ label, index }))
  const add = () => setEditor({ fields: labels.map(() => '') })
  const edit = (entry: BoardEntry) => setEditor({ id: entry.id, fields: entry.fields })

  async function run(action: () => Promise<void>) {
    if (handling.current) return
    handling.current = true; setBusy(true); setError('')
    try { await action() }
    catch (issue) { setError(issue instanceof Error ? issue.message : '操作失败，请重试。') }
    finally { handling.current = false; setBusy(false) }
  }

  function save(event: FormEvent) {
    event.preventDefault()
    if (!editor) return
    void run(async () => {
      boardResult(await desktop!.boards.putEntry(board.id, block.id, editor.fields, editor.id))
      if (!editor.id && kinds === 'table' && block.todayOnly) setTodayOnly(true)
      setEditor(null)
      await refresh()
    })
  }
  function remove(id: number, type: 'entry' | 'file') {
    if (!window.confirm(type === 'file' ? '从版面移除此附件？' : '删除这条版面记录？')) return
    void run(async () => { boardResult(await desktop!.boards.remove(board.id, id, type === 'file')); if (type === 'entry' && editor?.id === id) setEditor(null); await refresh() })
  }
  function attach(input?: File[]) {
    void run(async () => {
      const result = await desktop!.boards.attach(board.id, block.id, input)
      if (result.error) throw new Error(result.error.message)
      if (result.data) await refresh()
    })
  }

  if (kinds === 'progress') {
    const progress = board.progress
    return progress ? <div className="board-progress">
      <div><strong>{progress.name}</strong><span>{progress.percent}%</span></div>
      <progress aria-label={`${progress.name}进度`} value={progress.percent} max={100} />
      <p>{progress.done} / {progress.total} 项任务完成</p>
    </div> : <p className="board-empty-line">在上方选择要关联的计划。</p>
  }

  return <div className="board-content">
    {kinds === 'files' ? <>
      {files.length > 0 && <ul className="board-records">{files.map(file => <li key={file.id}>
        <button type="button" className="board-record-title" disabled={busy} onClick={() => void run(async () => { boardResult(await desktop!.boards.openFile(board.id, file.id)) })}>{file.name}</button>
        <span className="board-file-size">{file.size >= 1024 * 1024 ? `${(file.size / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(file.size / 1024))} KB`}</span>
        <button type="button" className="board-inline" aria-label={`移除 ${file.name}`} disabled={busy} onClick={() => remove(file.id, 'file')}>移除</button>
      </li>)}</ul>}
      <button type="button" className={`board-drop${dragging ? ' is-dragging' : ''}`} disabled={busy} onClick={() => attach()}
        onDragOver={event => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); setDragging(true) } }} onDragLeave={() => setDragging(false)}
        onDrop={event => { event.preventDefault(); setDragging(false); if (event.dataTransfer.files.length) attach(Array.from(event.dataTransfer.files)) }}>
        添加附件<span>点击选择或拖入 PDF、Word 等资料 · 单个文件 12 MB 以内</span>
      </button>
    </> : <>
      {kinds === 'table' && block.todayOnly && <label className="board-today"><input type="checkbox" checked={todayOnly} onChange={event => setTodayOnly(event.target.checked)} />仅看今日</label>}
      {kinds === 'table' && <div className="board-table-scroll"><table className="board-table">
        <thead><tr>{fields.map(({ label, index }) => <th key={index} scope="col">{label}</th>)}<th scope="col">操作</th></tr></thead>
        <tbody>{records.map(entry => <tr key={entry.id}>{fields.map(({ index }) => <td key={index}>{entry.fields[index]}</td>)}<td>
          <button type="button" className="board-inline" disabled={busy} onClick={() => edit(entry)}>编辑</button><button type="button" className="board-inline" disabled={busy} onClick={() => remove(entry.id, 'entry')}>删除</button>
        </td></tr>)}</tbody>
      </table></div>}
      {kinds !== 'table' && records.length > 0 && <ul className="board-records">{records.map(entry => <li key={entry.id}>
        {kinds === 'links' ? <button type="button" className="board-record-title" disabled={busy} title={entry.fields[1]} onClick={() => void run(async () => {
          const { error } = await desktop!.boards.openLink(entry.fields[1])
          if (error) throw new Error(error.message)
        })}>{entry.fields[0]} ↗</button> : <p className="board-note-text">{entry.fields[0]}</p>}
        <div className="board-record-actions"><button type="button" className="board-inline" disabled={busy} onClick={() => edit(entry)}>编辑</button><button type="button" className="board-inline" disabled={busy} onClick={() => remove(entry.id, 'entry')}>删除</button></div>
      </li>)}</ul>}
      {!records.length && !editor && <p className="board-empty-line">{todayOnly ? '今天还没有记录。' : '这里还没有记录。'}</p>}
      {editor ? <form className="board-editor" onSubmit={save}>
        {fields.map(({ label, index }, position) => <label key={index}>{label}{kinds === 'note'
          ? <textarea value={editor.fields[index]} rows={4} required maxLength={30_000} disabled={busy} onChange={event => setEditor({ ...editor, fields: [event.target.value] })} />
          : <input value={editor.fields[index]} type={kinds === 'links' && index === 1 ? 'url' : 'text'} required={kinds === 'links' || position === 0} maxLength={kinds === 'links' && index === 0 ? 160 : 2000} disabled={busy} onChange={event => setEditor({ ...editor, fields: editor.fields.map((field, i) => i === index ? event.target.value : field) })} />}
        </label>)}
        <div className="board-actions"><button className="board-pill" disabled={busy}>保存记录</button><button type="button" className="board-pill is-quiet" disabled={busy} onClick={() => { setEditor(null); setError('') }}>取消</button></div>
      </form> : <button type="button" className="board-pill is-quiet" disabled={busy} onClick={add}>{kinds === 'note' ? '+ 写笔记' : kinds === 'links' ? '+ 添加链接' : '+ 新增记录'}</button>}
    </>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </div>
}
