export interface BoardBlock {
  id: string
  kind: 'note' | 'table' | 'links' | 'files' | 'progress'
  title: string
  column: 'left' | 'right'
  columns?: string[]
  hiddenColumns?: number[]
  todayOnly?: boolean
}
export interface BoardDraft {
  boardId: number | null
  revision: number | null
  title: string
  description: string
  layout: 'single' | 'split'
  blocks: BoardBlock[]
  projectId: number | null
}
export interface BoardSummary {
  id: number
  title: string
  description: string
  layout: BoardDraft['layout']
  blocks: BoardBlock[]
  project_id: number | null
  revision: number
}
export interface BoardEntry { id: number; block_id: string; fields: string[]; entry_date: string }
export interface BoardFile { id: number; block_id: string; name: string; size: number }
export interface BoardPlan { id: number; name: string }
export interface BoardDetail extends BoardSummary {
  entries: BoardEntry[]
  files: BoardFile[]
  progress: (BoardPlan & { total: number; done: number; percent: number }) | null
}

export const boardTools = [
  { type: 'function', function: {
    name: 'list_boards', description: '查看本机已有自定义版面的标题、布局及组件编号。调整已有版面前先调用，使用正确的版面和组件编号。',
    parameters: { type: 'object', properties: {} },
  } },
  { type: 'function', function: {
    name: 'propose_board', description: '生成版面预览，由用户确认。新版面默认单栏，只放明确需要的组件。普通表格默认 1 列，生词表默认单词和释义 2 列。只有用户明确要求时才加例句、标签、掌握程度。调整旧版面先 list_boards，并带上原组件 id。隐藏列用 hideColumns，恢复用 columns 写出要显示的原列名。',
    parameters: { type: 'object', properties: {
      boardId: { type: 'integer', description: '已有版面编号。创建时省略。' },
      title: { type: 'string' }, description: { type: 'string', description: '简短说明' },
      layout: { type: 'string', enum: ['single', 'split'] },
      projectId: { type: 'integer', description: '仅用户明确指定关联计划时，先 get_projects 核对，再填已存在的计划编号。也可由用户在预览选择。' },
      blocks: { type: 'array', maxItems: 12, items: { type: 'object', properties: {
        id: { type: 'string', description: '已有组件编号，新增时省略。' },
        kind: { type: 'string', enum: ['note', 'table', 'links', 'files', 'progress'] },
        title: { type: 'string' }, column: { type: 'string', enum: ['left', 'right'] },
        columns: { type: 'array', maxItems: 4, items: { type: 'string' }, description: '新表列名，或旧表需要显示的原列名' },
        hideColumns: { type: 'array', maxItems: 3, items: { type: 'string' }, description: '旧表中要隐藏的原列名，值会保留' },
        todayOnly: { type: 'boolean', description: '表格默认仅显示今日记录，例如今日生词。' },
      }, required: ['kind', 'title', 'column'] } },
    }, required: ['title', 'layout', 'blocks'] },
  } },
  { type: 'function', function: { name: 'archive_board', description: '用户明确要求删除版面时，先 list_boards 核对编号，再移入可恢复的回收站。应用会确认，取消后不要重试。', parameters: {
    type: 'object', properties: { boardId: { type: 'integer' } }, required: ['boardId'],
  } } },
  { type: 'function', function: { name: 'add_board_rows', description: '用户明确要求向版面表格添加记录时，先 list_boards 核对版面和表格编号，再按可见列顺序整理每一条记录。支持一次粘贴多条生词。用户没有提供的选填内容可留空，应用会预览并确认。', parameters: {
    type: 'object', properties: { boardId: { type: 'integer' }, blockId: { type: 'string' }, rows: { type: 'array', maxItems: 100, items: { type: 'array', items: { type: 'string' } } } }, required: ['boardId', 'blockId', 'rows'],
  } } },
] as const

export function visibleBoardColumns(block: BoardBlock) {
  return (block.columns ?? []).map((label, index) => ({ label, index })).filter(({ index }) => !block.hiddenColumns?.includes(index))
}

export function boardResult<T>({ data, error }: { data: T | null; error: { message: string } | null }): T {
  if (error) throw new Error(error.message)
  if (data === null) throw new Error('没有收到版面数据。')
  return data
}

export function openBoards(id?: number) {
  window.location.hash = id ? `/boards/${id}` : '/boards'
}

export function composeBoard(prompt?: string) {
  window.location.hash = `/chat?compose=${encodeURIComponent(prompt ?? '帮我新建一个版面，我想用它来')}`
}
