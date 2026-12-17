import { useState } from 'react'
import { useFinance } from '../../hooks/useFinance'
import { localDate } from '../../lib/finance-utils'

const CATEGORIES_INCOME = ['工资', '奖金', '投资', '兼职', '红包', '其他']
const CATEGORIES_EXPENSE = ['餐饮', '交通', '购物', '住房', '娱乐', '医疗', '教育', '通讯', '其他']

export default function FinancePage() {
  const {
    ledgers, transactions, summary, loading, loadingTransactions, saving, error, refresh,
    activeLedgerId, setActiveLedgerId,
    createLedger, addTransaction, deleteTransaction,
  } = useFinance()

  const [showAddForm, setShowAddForm] = useState(false)
  const [showNewLedger, setShowNewLedger] = useState(false)
  const [formType, setFormType] = useState<'income' | 'expense'>('expense')
  const [formAmount, setFormAmount] = useState('')
  const [formCategory, setFormCategory] = useState('餐饮')
  const [formDesc, setFormDesc] = useState('')
  const [formDate, setFormDate] = useState(localDate())
  const [ledgerName, setLedgerName] = useState('')
  const [ledgerDesc, setLedgerDesc] = useState('')

  const handleAdd = async () => {
    const amount = Number(formAmount)
    const ok = await addTransaction({
      type: formType, amount, category: formCategory,
      description: formDesc, date: formDate,
    })
    if (ok) {
      setFormAmount(''); setFormDesc(''); setShowAddForm(false)
    }
  }

  const handleCreateLedger = async () => {
    if (!ledgerName.trim()) return
    const id = await createLedger(ledgerName.trim(), ledgerDesc.trim())
    if (id) {
      setLedgerName(''); setLedgerDesc(''); setShowNewLedger(false)
    }
  }

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center">
        <p className="text-app-textDim">加载中...</p>
      </div>
    )
  }

  return (
    <div className="page-enter h-full flex flex-col">
      {/* Header */}
      <div className="px-4 py-3 border-b border-app-border bg-app-surface flex items-center justify-between">
        <h2 className="text-sm font-medium text-app-text">小小账本</h2>
        <div className="flex items-center gap-2">
          <select
            aria-label="选择账本" disabled={saving || !ledgers.length} value={activeLedgerId || ''}
            onChange={(e) => { setActiveLedgerId(Number(e.target.value)); setShowAddForm(false) }}
            className="max-w-36 bg-app-bg border border-app-border rounded-lg px-2 py-1 text-xs text-app-text focus:outline-none"
          >
            {!ledgers.length && <option value="">尚无账本</option>}
            {ledgers.map((l) => (
              <option key={l.id} value={l.id}>{l.name}</option>
            ))}
          </select>
          <button
            disabled={saving} onClick={() => setShowNewLedger(!showNewLedger)}
            className="text-xs bg-app-accent hover:bg-app-accentHover text-white px-2.5 py-1 rounded-lg transition-colors"
          >
            + 新账本
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-2xl mx-auto py-6 px-4 space-y-6">
          <div><p className="text-xs tracking-widest text-app-accent mb-2">MONEY & LITTLE THINGS</p><h1 className="text-2xl font-semibold">照顾每一份收支</h1><p className="text-sm text-app-textDim mt-2">看见生活的花费，也看见慢慢积累的余裕。</p></div>
          {error && <div role="alert" className="rounded-xl bg-red-500/10 p-4 text-sm text-red-700">{error}<button onClick={() => void refresh()} className="ml-3 underline">重新加载</button></div>}
          {/* New ledger form */}
          {showNewLedger && (
            <div className="bg-app-surface border border-app-border rounded-xl p-4 space-y-3">
              <h3 className="text-sm font-medium text-app-text">创建新账本</h3>
              <input disabled={saving} aria-label="账本名称" maxLength={80} value={ledgerName} onChange={(e) => setLedgerName(e.target.value)}
                placeholder="账本名称" className="w-full bg-app-bg border border-app-border rounded-lg px-3 py-2 text-sm text-app-text focus:outline-none focus:border-app-accent" />
              <input disabled={saving} aria-label="账本描述" maxLength={500} value={ledgerDesc} onChange={(e) => setLedgerDesc(e.target.value)}
                placeholder="描述（可选）" className="w-full bg-app-bg border border-app-border rounded-lg px-3 py-2 text-sm text-app-text focus:outline-none focus:border-app-accent" />
              <div className="flex gap-2 justify-end">
                <button disabled={saving} onClick={() => setShowNewLedger(false)}
                  className="px-3 py-1.5 text-xs text-app-textDim hover:text-app-text">取消</button>
                <button disabled={saving || !ledgerName.trim()} onClick={handleCreateLedger}
                  className="px-3 py-1.5 text-xs bg-app-accent hover:bg-app-accentHover text-white rounded-lg">创建</button>
              </div>
            </div>
          )}

          {/* Summary cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3" aria-busy={loadingTransactions}>
            <div className="bg-app-surface border border-app-border rounded-xl p-4 text-center">
              <div className="text-xs text-app-textMuted mb-1">收入</div>
              <div className="text-lg font-bold text-green-400">¥{summary.totalIncome.toFixed(2)}</div>
            </div>
            <div className="bg-app-surface border border-app-border rounded-xl p-4 text-center">
              <div className="text-xs text-app-textMuted mb-1">支出</div>
              <div className="text-lg font-bold text-red-400">¥{summary.totalExpense.toFixed(2)}</div>
            </div>
            <div className="bg-app-surface border border-app-border rounded-xl p-4 text-center">
              <div className="text-xs text-app-textMuted mb-1">结余</div>
              <div className={`text-lg font-bold ${summary.balance >= 0 ? 'text-app-accent' : 'text-red-400'}`}>
                ¥{summary.balance.toFixed(2)}
              </div>
            </div>
          </div>

          {/* Category breakdown */}
          {summary.byCategory.length > 0 && (
            <div className="bg-app-surface border border-app-border rounded-xl p-4">
              <h3 className="text-sm font-medium text-app-text mb-3">支出分类 · 全部记录</h3>
              <div className="space-y-2">
                {summary.byCategory.map((c) => (
                  <div key={c.category} className="flex justify-between items-center text-sm">
                    <span className="text-app-textDim">{c.category}</span>
                    <span className="text-app-text font-medium">¥{c.amount.toFixed(2)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Add transaction */}
          {activeLedgerId && (!showAddForm ? (
            <button onClick={() => setShowAddForm(true)}
              className="w-full border-2 border-dashed border-app-border rounded-xl py-3 text-sm text-app-textMuted hover:text-app-text hover:border-app-accent transition-colors">
              + 记一笔
            </button>
          ) : (
            <div className="bg-app-surface border border-app-border rounded-xl p-4 space-y-3">
              <h3 className="text-sm font-medium text-app-text">记一笔</h3>
              <div className="flex gap-2">
                <button disabled={saving} aria-pressed={formType === 'expense'} onClick={() => { setFormType('expense'); setFormCategory('餐饮') }}
                  className={`flex-1 py-1.5 rounded-lg text-xs transition-colors ${formType === 'expense' ? 'bg-red-500/20 text-red-400 border border-red-500/30' : 'bg-app-bg text-app-textDim'}`}>💸 支出</button>
                <button disabled={saving} aria-pressed={formType === 'income'} onClick={() => { setFormType('income'); setFormCategory('工资') }}
                  className={`flex-1 py-1.5 rounded-lg text-xs transition-colors ${formType === 'income' ? 'bg-green-500/20 text-green-400 border border-green-500/30' : 'bg-app-bg text-app-textDim'}`}>💰 收入</button>
              </div>
              <div className="flex gap-2">
                <input disabled={saving} aria-label="金额（元）" min="0.01" max="999999999.99" value={formAmount} onChange={(e) => setFormAmount(e.target.value)}
                  type="number" step="0.01" placeholder="金额"
                  className="w-24 bg-app-bg border border-app-border rounded-lg px-3 py-2 text-sm text-app-text focus:outline-none focus:border-app-accent" />
                <select disabled={saving} aria-label="收支分类" value={formCategory} onChange={(e) => setFormCategory(e.target.value)}
                  className="min-w-0 flex-1 bg-app-bg border border-app-border rounded-lg px-2 py-2 text-xs text-app-text focus:outline-none">
                  {(formType === 'income' ? CATEGORIES_INCOME : CATEGORIES_EXPENSE).map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <input disabled={saving} aria-label="交易备注" maxLength={500} value={formDesc} onChange={(e) => setFormDesc(e.target.value)}
                placeholder="备注（可选）" className="w-full bg-app-bg border border-app-border rounded-lg px-3 py-2 text-sm text-app-text focus:outline-none focus:border-app-accent" />
              <input disabled={saving} aria-label="交易日期" value={formDate} onChange={(e) => setFormDate(e.target.value)}
                type="date" className="w-full bg-app-bg border border-app-border rounded-lg px-3 py-2 text-sm text-app-text focus:outline-none focus:border-app-accent" />
              <div className="flex gap-2 justify-end">
                <button disabled={saving} onClick={() => setShowAddForm(false)}
                  className="px-3 py-1.5 text-xs text-app-textDim hover:text-app-text">取消</button>
                <button disabled={saving || !formAmount || !formDate} onClick={handleAdd}
                  className="px-4 py-1.5 text-xs bg-app-accent hover:bg-app-accentHover text-white rounded-lg">{saving ? '保存中…' : '记录'}</button>
              </div>
            </div>
          ))}

          {loadingTransactions && <p role="status" className="text-sm text-app-textDim">正在更新账本…</p>}
          {/* Transaction list */}
          {transactions.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-sm font-medium text-app-text">全部交易 · {transactions.length} 笔</h3>
              {transactions.map((t) => (
                <div key={t.id}
                  className="bg-app-surface border border-app-border rounded-lg px-4 py-3 flex items-center justify-between group">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-lg">{t.type === 'income' ? '💰' : '💸'}</span>
                    <div>
                      <div className="text-sm text-app-text">{t.category}</div>
                      {t.description && <div className="text-xs text-app-textMuted break-words">{t.description}</div>}
                      <div className="text-[10px] text-app-textMuted">{t.date}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className={`text-sm font-medium ${t.type === 'income' ? 'text-green-400' : 'text-red-400'}`}>
                      {t.type === 'income' ? '+' : '-'}¥{t.amount.toFixed(2)}
                    </span>
                    <button
                      aria-label={`删除 ${t.date} 的${t.category}记录`} disabled={saving} onClick={() => { if (window.confirm('删除这笔交易？删除后无法恢复。')) void deleteTransaction(t.id) }}
                      className="text-xs text-app-textMuted hover:text-red-400 transition-all"
                    >
                      🗑️
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {!loadingTransactions && transactions.length === 0 && (
            <div className="text-center py-12 text-app-textMuted text-sm">
              <p className="text-3xl mb-2">📝</p>
              <p>{ledgers.length ? '账本的第一页，等你写下' : '从一本属于你的账本开始'}</p>
              <p className="text-xs mt-2">{ledgers.length ? '记下一笔收入或花费，慢慢了解自己的生活。' : '创建账本后，就能记录收支、查看结余。'}</p>
              {!ledgers.length && <button onClick={() => setShowNewLedger(true)} className="mt-4 rounded-full bg-app-accent px-5 py-2 text-white">创建第一个账本</button>}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
