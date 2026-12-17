import { useCallback, useEffect, useRef, useState } from 'react'
import { boardResult, composeBoard, openBoards, type BoardDetail, type BoardPlan, type BoardSummary } from '../../lib/boards'
import { desktop } from '../../lib/desktop'
import BoardContent from './BoardContent'
import { BoardGrid } from './BoardGrid'
import { PlanSelect } from './BoardReview'

function selectedBoard() {
  const match = window.location.hash.match(/^#\/boards\/(\d+)$/)
  return match && Number.isSafeInteger(Number(match[1])) ? Number(match[1]) : null
}

export default function BoardsPage() {
  const [id, setId] = useState(selectedBoard)
  const [items, setItems] = useState<BoardSummary[]>([])
  const [archived, setArchived] = useState(false)
  const [detail, setDetail] = useState<BoardDetail | null>(null)
  const [plans, setPlans] = useState<BoardPlan[]>([])
  const [loading, setLoading] = useState(true)
  const [linking, setLinking] = useState(false)
  const [error, setError] = useState('')
  const request = useRef(0)
  const planRequest = useRef(false)

  const refresh = useCallback(async () => {
    const generation = ++request.current
    try {
      if (id === null) {
        const result = boardResult(await desktop!.boards.list(archived))
        if (generation === request.current) setItems(result)
      } else {
        const [record, projects] = await Promise.all([desktop!.boards.read(id), desktop!.boards.plans()])
        if (generation === request.current) { setDetail(boardResult(record)); setPlans(boardResult(projects)) }
      }
      if (generation === request.current) setError('')
    } catch (issue) {
      if (generation === request.current) setError(issue instanceof Error ? issue.message : '无法读取版面。')
    } finally { if (generation === request.current) setLoading(false) }
  }, [id, archived])

  useEffect(() => {
    const navigate = () => { if (window.location.hash.startsWith('#/boards')) setId(selectedBoard()) }
    navigate()
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  useEffect(() => {
    const generation = request
    setLoading(true)
    void refresh()
    const changed = () => void refresh()
    window.addEventListener('lifeos:data-changed', changed)
    return () => { generation.current++; window.removeEventListener('lifeos:data-changed', changed) }
  }, [refresh])

  async function updatePlan(projectId: number | null) {
    if (!detail || id !== detail.id || planRequest.current) return
    planRequest.current = true; setLinking(true); setError('')
    try {
      const updated = boardResult(await desktop!.boards.setPlan(detail.id, projectId))
      if (selectedBoard() === updated.id) await refresh()
    } catch (issue) { setError(issue instanceof Error ? issue.message : '关联计划失败。') }
    finally { planRequest.current = false; setLinking(false) }
  }

  const board = detail?.id === id ? detail : null
  async function move(item: BoardSummary, archive: boolean) {
    try {
      boardResult(await desktop!.boards.archive(item.id, item.revision, archive))
      if (archive) { setArchived(false); openBoards() }
      else await refresh()
    } catch (issue) { setError(issue instanceof Error ? issue.message : '版面操作失败。') }
  }
  return <div className="boards-page">
    <div className="boards-shell">
      {id !== null && <button type="button" className="board-pill is-quiet board-back" onClick={() => openBoards()}>‹ 全部版面</button>}
      {id === null && <header className="boards-hero">
        <div><h1>{archived ? '版面回收站' : '我的版面'}</h1><p>{archived ? '可以恢复移入这里的版面和资料。' : '按主题收纳你的笔记、清单和资料。'}</p></div>
        <div className="board-actions"><button type="button" className="board-pill is-quiet" onClick={() => setArchived(!archived)}>{archived ? '返回版面' : '回收站'}</button>{!archived && <button type="button" className="board-pill" onClick={() => composeBoard()}>和 AI 创建<span aria-hidden="true" className="board-button-icon">✧</span></button>}</div>
      </header>}
      {board && <header className="boards-hero board-detail-hero">
        <div><h1>{board.title}</h1>{board.description && <p>{board.description}</p>}</div>
        <button type="button" className="board-pill is-quiet" onClick={() => composeBoard(`请调整「${board.title}」（版面编号 ${board.id}）。我想`)}>和 AI 调整<span aria-hidden="true" className="board-button-icon">✧</span></button>
      </header>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {loading && !board && <p className="board-empty-line" role="status">正在打开版面…</p>}
      {id === null && !loading && !error && (items.length ? <div className="board-collection">
        {items.map(item => <div className="board-bezel" key={item.id}><button className="board-collection-card board-panel" type="button" onClick={() => archived ? void move(item, false) : openBoards(item.id)}>
          <span className="board-card-layout" aria-hidden="true">{item.layout === 'split' ? '▥' : '▤'}</span>
          <span className="board-card-main"><strong>{item.title}</strong>{item.description && <span>{item.description}</span>}</span>
          {archived ? <span>恢复</span> : <span className="board-button-icon" aria-hidden="true">›</span>}
        </button></div>)}
      </div> : <div className="board-bezel"><div className="board-panel board-empty-state"><h2>{archived ? '回收站是空的' : '还没有版面'}</h2>{!archived && <><p>试试描述一个你想建立的空间。</p><button type="button" className="board-pill is-quiet" onClick={() => composeBoard('我最近在备考雅思。请建一个双栏版面，左侧是只含单词和释义的今日生词表，右侧是真题链接和 PDF、Word 资料。')}>试试雅思备考版面 <span className="board-button-icon" aria-hidden="true">↗</span></button></>}</div></div>)}
      {board && <>
        <div className="board-toolbar justify-between gap-2"><PlanSelect plans={plans} value={board.project_id} disabled={linking} onChange={projectId => void updatePlan(projectId)} /><button type="button" className="board-inline" onClick={() => { if (window.confirm(`将「${board.title}」及其中 ${board.entries.length} 条记录、${board.files.length} 个附件移入回收站？关联计划会保留。`)) void move(board, true) }}>移入回收站</button></div>
        <BoardGrid layout={board.layout} blocks={board.blocks} render={block => <BoardContent key={block.id} board={board} block={block} refresh={refresh} />} />
      </>}
    </div>
  </div>
}
