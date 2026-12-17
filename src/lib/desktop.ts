import type { BoardDetail, BoardDraft, BoardFile, BoardPlan, BoardSummary } from './boards'
import type { CompanionInput, CompanionItem } from './companion'

interface Result<T> {
  data: T | null
  error: { message: string } | null
}

interface QueryRequest {
  table: string
  action: 'select' | 'insert' | 'upsert' | 'update' | 'delete'
  selection?: string
  row?: Record<string, unknown>
  conflict?: string
  filters: { field: string; operator: string; input: unknown }[]
  orders: { field: string; ascending: boolean }[]
  limit: number
  offset: number
  cardinality?: 'single' | 'maybe'
}

export interface ModelSettings { endpoint: string; model: string; hasKey: boolean }

declare global {
  interface Window {
    lifeOS?: {
      query: (request: QueryRequest) => Promise<Result<unknown>>
      replaceTurn: (args: Record<string, unknown>) => Promise<Result<unknown>>
      getModel: () => Promise<Result<ModelSettings>>
      saveModel: (settings: { endpoint: string; model: string; apiKey: string; clearKey: boolean }) => Promise<Result<ModelSettings>>
      chat: (id: string, body: unknown) => Promise<Result<unknown>>
      stopChat: (id: string) => void
      exportBackup: () => Promise<Result<boolean>>
      restoreBackup: () => Promise<Result<boolean>>
      companion: {
        list: () => Promise<Result<CompanionItem[]>>
        active: () => Promise<Result<Pick<CompanionItem, 'id' | 'title' | 'body'>>>
        save: (item: CompanionInput) => Promise<Result<CompanionItem>>
        setActive: (id: number | null) => Promise<Result<boolean>>
        remove: (id: number) => Promise<Result<boolean>>
      }
      boards: {
        list: (archived?: boolean) => Promise<Result<BoardSummary[]>>
        read: (id: number) => Promise<Result<BoardDetail>>
        plans: () => Promise<Result<BoardPlan[]>>
        draft: (draft: object) => Promise<Result<BoardDraft>>
        save: (draft: BoardDraft) => Promise<Result<number>>
        setPlan: (id: number, projectId: number | null) => Promise<Result<BoardDetail>>
        archive: (id: number, revision: number, archived: boolean) => Promise<Result<boolean>>
        putEntry: (boardId: number, blockId: string, fields: string[], id?: number) => Promise<Result<number>>
        addRows: (boardId: number, blockId: string, rows: string[][]) => Promise<Result<number>>
        remove: (boardId: number, id: number, attachment?: boolean) => Promise<Result<boolean>>
        attach: (boardId: number, blockId: string, files?: File[]) => Promise<Result<BoardFile[]>>
        openFile: (boardId: number, id: number) => Promise<Result<boolean>>
        openLink: (url: string) => Promise<Result<void>>
      }
    }
  }
}

export const desktop = window.lifeOS

// Match the query shapes used by the existing pages and tools at the storage boundary.
class LocalQuery implements PromiseLike<Result<unknown>> {
  private request: QueryRequest

  constructor(table: string) {
    this.request = { table, action: 'select', filters: [], orders: [], limit: -1, offset: 0 }
  }

  select(selection = '*') { this.request.selection = selection; return this }
  insert(row: Record<string, unknown>) { Object.assign(this.request, { action: 'insert', row }); return this }
  update(row: Record<string, unknown>) { Object.assign(this.request, { action: 'update', row }); return this }
  upsert(row: Record<string, unknown>, options?: { onConflict?: string }) {
    Object.assign(this.request, { action: 'upsert', row, conflict: options?.onConflict })
    return this
  }
  delete() { this.request.action = 'delete'; return this }

  private filter(field: string, operator: string, input: unknown) {
    this.request.filters.push({ field, operator, input })
    return this
  }

  eq(field: string, input: unknown) { return this.filter(field, 'eq', input) }
  gt(field: string, input: unknown) { return this.filter(field, 'gt', input) }
  gte(field: string, input: unknown) { return this.filter(field, 'gte', input) }
  lt(field: string, input: unknown) { return this.filter(field, 'lt', input) }
  lte(field: string, input: unknown) { return this.filter(field, 'lte', input) }
  in(field: string, input: unknown[]) { return this.filter(field, 'in', input) }
  order(field: string, options?: { ascending?: boolean }) {
    this.request.orders.push({ field, ascending: options?.ascending ?? true })
    return this
  }
  limit(limit: number) { this.request.limit = limit; return this }
  range(from: number, to: number) {
    Object.assign(this.request, { offset: from, limit: to - from + 1 })
    return this
  }
  single() { this.request.cardinality = 'single'; return this }
  maybeSingle() { this.request.cardinality = 'maybe'; return this }

  then<TResult1 = Result<unknown>, TResult2 = never>(
    onfulfilled?: ((result: Result<unknown>) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((error: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ) {
    return desktop!.query(this.request).then(onfulfilled, onrejected)
  }
}

function localRpc(name: string, args: Record<string, unknown>) {
  const result = name === 'replace_chat_turn' ? desktop!.replaceTurn(args)
    : Promise.resolve({ data: null, error: { message: '本地版不支持此数据操作。' } })
  return Object.assign(result, {
    single: async () => {
      const response = await result
      return Array.isArray(response.data) ? { ...response, data: response.data[0] ?? null } : response
    },
  })
}

export const localData = {
  from: (table: string) => new LocalQuery(table),
  rpc: localRpc,
}
