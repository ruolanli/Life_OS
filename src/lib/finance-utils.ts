import type { FinanceSummary, Transaction } from '../types'

export function localDate(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}
export function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T12:00:00`)
  return Number.isFinite(date.getTime()) && localDate(date) === value
}
export function validAmount(amount: number): boolean {
  return Number.isFinite(amount) && amount > 0 && amount <= 999999999.99
    && Math.abs(amount * 100 - Math.round(amount * 100)) < 0.0001
}
/** Sum in integer cents. Categories describe expenses only, never income. */
export function summarizeTransactions(transactions: Pick<Transaction, 'type' | 'amount' | 'category'>[]): FinanceSummary {
  let income = 0
  let expense = 0
  const categories = new Map<string, number>()
  for (const transaction of transactions) {
    const amount = Number(transaction.amount)
    if (!Number.isFinite(amount) || amount < 0) continue
    const cents = Math.round(amount * 100)
    if (transaction.type === 'income') income += cents
    else if (transaction.type === 'expense') {
      expense += cents
      const category = transaction.category || '其他'
      categories.set(category, (categories.get(category) || 0) + cents)
    }
  }
  return { totalIncome: income / 100, totalExpense: expense / 100, balance: (income - expense) / 100,
    byCategory: [...categories].map(([category, cents]) => ({ category, amount: cents / 100 })).sort((a, b) => b.amount - a.amount) }
}
export function notifyDataChanged() {
  window.dispatchEvent(new Event('lifeos:data-changed'))
}
export function errorMessage(error: unknown): string {
  return error && typeof error === 'object' && 'message' in error
    ? String(error.message) : '连接失败，请稍后重试。你的输入仍然保留。'
}
