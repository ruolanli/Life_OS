import type { ReactNode } from 'react'
import type { BoardBlock, BoardDraft } from '../../lib/boards'

const details = {
  note: { label: '笔记', mark: '笔' }, table: { label: '表格', mark: '表' },
  links: { label: '链接', mark: '链' }, files: { label: '附件', mark: '档' }, progress: { label: '计划进度', mark: '进' },
}

export function BoardGrid({ layout, blocks, render }: {
  layout: BoardDraft['layout']; blocks: BoardBlock[]; render: (block: BoardBlock) => ReactNode
}) {
  const split = layout === 'split' && blocks.some(block => block.column === 'left') && blocks.some(block => block.column === 'right')
  const columns = split ? [blocks.filter(block => block.column === 'left'), blocks.filter(block => block.column === 'right')] : [blocks]
  return <div className={`board-grid${split ? ' is-split' : ''}`}>
    {columns.map((column, index) => <div className="board-column" key={index}>
      {column.map(block => <div className="board-bezel" key={block.id}>
        <section className="board-panel" aria-label={block.title}>
          <header className="board-panel-header">
            <span className={`board-mark board-mark-${block.kind}`} aria-hidden="true">{details[block.kind].mark}</span>
            <div><h3>{block.title}</h3><span>{details[block.kind].label}{block.todayOnly ? ' · 默认显示今日' : ''}</span></div>
          </header>
          {render(block)}
        </section>
      </div>)}
    </div>)}
  </div>
}
