import { supabase } from './supabase'
import { errorMessage, localDate, notifyDataChanged, summarizeTransactions, validAmount, validDate } from './finance-utils'
import type { Ledger, Transaction } from '../types'

export const financeTools = [
  {
    type: 'function' as const,
    function: {
      name: 'get_ledgers',
      description: '获取所有账本列表。当用户询问有哪些账本时调用。',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'create_ledger',
      description: '创建新账本。当用户要求创建账本时调用。',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: '账本名称' },
          description: { type: 'string', description: '账本描述（可选）' },
        },
        required: ['name'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'get_finance_summary',
      description: '获取财务汇总：总收入、总支出、结余、各分类统计。可指定账本和日期范围。',
      parameters: {
        type: 'object',
        properties: {
          ledger_id: { type: 'number', description: '账本 ID（可选，不传则汇总所有）' },
          start_date: { type: 'string', description: '开始日期 YYYY-MM-DD（可选）' },
          end_date: { type: 'string', description: '结束日期 YYYY-MM-DD（可选）' },
        },
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'get_transactions',
      description: '获取交易记录列表。可按账本、类型、日期范围、分类筛选。',
      parameters: {
        type: 'object',
        properties: {
          ledger_id: { type: 'number', description: '账本 ID（可选）' },
          type: { type: 'string', enum: ['income', 'expense'], description: '交易类型（可选）' },
          category: { type: 'string', description: '分类（可选）' },
          start_date: { type: 'string', description: '开始日期 YYYY-MM-DD（可选）' },
          end_date: { type: 'string', description: '结束日期 YYYY-MM-DD（可选）' },
          limit: { type: 'number', description: '返回条数限制，默认 20' },
        },
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'add_transaction',
      description: '添加一笔交易记录（收入或支出）。当用户要求记账时调用此工具。',
      parameters: {
        type: 'object',
        properties: {
          ledger_id: { type: 'number', description: '账本 ID（必填）' },
          type: { type: 'string', enum: ['income', 'expense'], description: '收入还是支出' },
          amount: { type: 'number', description: '金额' },
          category: { type: 'string', description: '分类，如"餐饮"、"交通"、"工资"等' },
          description: { type: 'string', description: '备注（可选）' },
          date: { type: 'string', description: '日期 YYYY-MM-DD（可选，默认今天）' },
        },
        required: ['ledger_id', 'type', 'amount'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'delete_transaction',
      description: '删除一笔交易记录。',
      parameters: {
        type: 'object',
        properties: {
          transaction_id: { type: 'number', description: '交易 ID' },
        },
        required: ['transaction_id'],
      },
    },
  },
]

export async function executeFinanceTool(name: string, args: Record<string, unknown>): Promise<string> {
  try { return await runFinanceTool(name, args) }
  catch (error) { return `财务操作失败: ${errorMessage(error)}` }
}

async function runFinanceTool(name: string, args: Record<string, unknown>): Promise<string> {
  for (const key of ['ledger_id', 'transaction_id']) {
    if (args[key] !== undefined && (!Number.isSafeInteger(args[key]) || Number(args[key]) <= 0)) return `${key} 必须是有效的记录 ID。`
  }
  for (const key of ['start_date', 'end_date', 'date']) {
    if (args[key] !== undefined && (typeof args[key] !== 'string' || !validDate(args[key] as string))) return `${key} 必须是有效的 YYYY-MM-DD 日期。`
  }
  if (args.start_date && args.end_date && String(args.start_date) > String(args.end_date)) return '开始日期不能晚于结束日期。'
  if (args.type !== undefined && args.type !== 'income' && args.type !== 'expense') return '交易类型必须是 income 或 expense。'
  switch (name) {
    case 'get_ledgers': {
      const { data, error } = await supabase.from('ledgers').select('*').order('created_at', { ascending: false })
      if (error) throw error
      if (!data?.length) return '暂无账本，请先创建一个账本。'
      return (data as Ledger[]).map((ledger) => `[${ledger.id}] ${ledger.name}${ledger.description ? ` - ${ledger.description}` : ''}`).join('\n')
    }
    case 'create_ledger': {
      if (typeof args.name !== 'string' || !args.name.trim() || args.name.length > 80) return '请提供 1 到 80 字的账本名称。'
      const name = args.name.trim()
      const description = typeof args.description === 'string' ? args.description.slice(0, 500) : ''
      const { data, error } = await supabase.from('ledgers').insert({ name, description }).select('id').single()
      if (error) throw error
      notifyDataChanged()
      return `账本"${name}"已创建，ID: ${data.id}`
    }
    case 'get_finance_summary': {
      const transactions: Transaction[] = []
      for (let offset = 0; ; offset += 500) {
        let query = supabase.from('transactions').select('*').order('id', { ascending: true }).range(offset, offset + 499)
        if (args.ledger_id) query = query.eq('ledger_id', args.ledger_id)
        if (args.start_date) query = query.gte('date', args.start_date)
        if (args.end_date) query = query.lte('date', args.end_date)
        const { data, error } = await query
        if (error) throw error
        transactions.push(...(data || []) as Transaction[])
        if (!data || data.length < 500) break
      }
      const summary = summarizeTransactions(transactions)
      return [
        `总收入: ¥${summary.totalIncome.toFixed(2)}`,
        `总支出: ¥${summary.totalExpense.toFixed(2)}`,
        `结余: ¥${summary.balance.toFixed(2)}`,
        '支出分类:',
        summary.byCategory.map((category) => `  ${category.category}: ¥${category.amount.toFixed(2)}`).join('\n') || '  暂无数据',
      ].join('\n')
    }
    case 'get_transactions': {
      if (args.limit !== undefined && (!Number.isInteger(args.limit) || Number(args.limit) < 1 || Number(args.limit) > 100)) return '返回条数应为 1 到 100 的整数。'
      let query = supabase.from('transactions').select('*').order('date', { ascending: false }).order('id', { ascending: false })
      if (args.ledger_id) query = query.eq('ledger_id', args.ledger_id)
      if (args.type) query = query.eq('type', args.type)
      if (args.category) query = query.eq('category', args.category)
      if (args.start_date) query = query.gte('date', args.start_date)
      if (args.end_date) query = query.lte('date', args.end_date)
      const { data, error } = await query.limit(Number(args.limit || 20))
      if (error) throw error
      if (!data?.length) return '暂无交易记录'
      return (data as Transaction[]).map((transaction) =>
        `${transaction.type === 'income' ? '收入' : '支出'} | ${transaction.date} | ${transaction.category} | ¥${Number(transaction.amount).toFixed(2)} | ${transaction.description || ''} [ID:${transaction.id}]`
      ).join('\n')
    }
    case 'add_transaction': {
      if (!args.ledger_id || !args.type) return '请提供账本 ID 和交易类型。'
      if (typeof args.amount !== 'number' || !validAmount(args.amount)) return '金额须大于 0，最多两位小数，且不超过 999,999,999.99。'
      const insert = {
        ledger_id: args.ledger_id, type: args.type, amount: args.amount,
        category: typeof args.category === 'string' && args.category.trim() ? args.category.trim().slice(0, 80) : '其他',
        description: typeof args.description === 'string' ? args.description.slice(0, 500) : '',
        date: typeof args.date === 'string' ? args.date : localDate(),
      }
      const { data, error } = await supabase.from('transactions').insert(insert).select('id').single()
      if (error) throw error
      notifyDataChanged()
      return `${insert.type === 'income' ? '收入' : '支出'}已记录: ${insert.date} | ${insert.category} | ¥${insert.amount.toFixed(2)} [ID:${data.id}]`
    }
    case 'delete_transaction': {
      if (!args.transaction_id) return '请提供交易 ID。'
      const { data, error } = await supabase.from('transactions').delete().eq('id', args.transaction_id).select('id')
      if (error) throw error
      if (!data?.length) return '未找到该交易，未删除任何记录。'
      notifyDataChanged()
      return `交易 ID:${args.transaction_id} 已删除`
    }
    default: return `未知财务工具: ${name}`
  }
}
