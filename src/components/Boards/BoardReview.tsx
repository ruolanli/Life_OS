import { useEffect, useRef, useState } from 'react'
import { boardResult, visibleBoardColumns, type BoardDraft, type BoardPlan } from '../../lib/boards'
import { desktop } from '../../lib/desktop'
import { BoardGrid } from './BoardGrid'

export function PlanSelect({ plans, value, onChange, disabled }: {
  plans: BoardPlan[]; value: number | null; onChange: (id: number | null) => void; disabled?: boolean
}) {
  return <label className="board-plan-picker">关联计划<select value={value ?? ''} disabled={disabled} onChange={event => onChange(event.target.value ? Number(event.target.value) : null)}>
    <option value="">不关联计划</option>
    {plans.map(plan => <option key={plan.id} value={plan.id}>{plan.name}</option>)}
  </select></label>
}

export default function BoardReview({ draft, finish }: { draft: BoardDraft; finish: (id: number | null) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const lock = useRef(false)
  const [project, setProject] = useState(draft.projectId)
  const [draftBlocks, setDraftBlocks] = useState(draft.blocks)
  const [plans, setPlans] = useState<BoardPlan[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    let current = true
    desktop!.boards.plans().then(result => { if (current) setPlans(boardResult(result)) })
      .catch(issue => { if (current) setError(issue.message) })
    return () => { current = false; element.close() }
  }, [])

  const blocks = project != null && !draftBlocks.some(block => block.kind === 'progress')
    ? [...draftBlocks, { id: 'preview-progress', kind: 'progress' as const, title: '计划进度', column: draft.layout === 'split' ? 'right' as const : 'left' as const }]
    : draftBlocks

  async function save() {
    if (lock.current) return
    lock.current = true; setSaving(true); setError('')
    try {
      const blocks = draft.boardId === null ? draftBlocks.map(block => block.kind === 'table' && block.hiddenColumns?.length
        ? { ...block, columns: visibleBoardColumns(block).map(column => column.label), hiddenColumns: [] } : block) : draftBlocks
      finish(boardResult(await desktop!.boards.save({ ...draft, blocks, projectId: project })))
    }
    catch (issue) { setError(issue instanceof Error ? issue.message : '版面保存失败。') }
    finally { lock.current = false; setSaving(false) }
  }

  return <dialog ref={dialog} className="board-review" aria-labelledby="board-review-title" onCancel={event => { event.preventDefault(); if (!lock.current) finish(null) }}>
    <div className="board-review-inner">
      <header className="board-review-header">
        <div><p>版面预览</p><h2 id="board-review-title">{draft.title}</h2>{draft.description && <p>{draft.description}</p>}</div>
        <button type="button" className="board-pill is-quiet" aria-label="关闭版面预览" disabled={saving} onClick={() => finish(null)}>×</button>
      </header>
      <BoardGrid layout={draft.layout} blocks={blocks} render={block => <><p className="board-preview-detail">{
        block.kind === 'table' ? visibleBoardColumns(block).map(column => column.label).join(' · ') : block.kind === 'links' ? '保存网页和参考资料链接' :
          block.kind === 'files' ? '在版面里添加 PDF、Word 等本机资料' : block.kind === 'progress' ? plans.find(plan => plan.id === project)?.name ?? '可任选一个已有计划' : '记录笔记和想法'
      }</p>{block.kind === 'table' && (block.columns?.length ?? 0) > 1 && <details className="board-preview-detail">
        <summary>选择显示列</summary>
        <div className="board-column-picker">{block.columns?.map((label, index) => {
          const hidden = block.hiddenColumns?.includes(index) ?? false
          return <label key={index}><input type="checkbox" checked={!hidden} disabled={saving || (!hidden && visibleBoardColumns(block).length === 1)} onChange={event => {
            const displayed = event.target.checked
            setDraftBlocks(current => current.map(item => item.id === block.id ? { ...item, hiddenColumns: displayed ? (item.hiddenColumns ?? []).filter(i => i !== index) : [...(item.hiddenColumns ?? []), index] } : item))
          }} />{label}</label>
        })}</div>
      </details>}</>} />
      {error && <p className="form-error" role="alert">{error}</p>}
      <footer className="board-review-actions">
        <PlanSelect plans={plans} value={project} onChange={setProject} disabled={saving} />
        <div className="board-actions"><button type="button" className="board-pill is-quiet" disabled={saving} onClick={() => finish(null)}>取消草稿</button><button type="button" className="board-pill" disabled={saving} onClick={() => void save()}>{saving ? '正在保存…' : '确认保存版面'}</button></div>
      </footer>
    </div>
  </dialog>
}
