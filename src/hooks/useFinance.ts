import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { supabase } from '../lib/supabase'
import { errorMessage, summarizeTransactions, validAmount, validDate } from '../lib/finance-utils'
import type { Ledger, Transaction } from '../types'

export function useFinance() {
  const [ledgers, setLedgers] = useState<Ledger[]>([])
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [loading, setLoading] = useState(true)
  const [loadingTransactions, setLoadingTransactions] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [activeLedgerId, setActiveLedgerIdState] = useState<number | null>(null)
  const ledgerRef = useRef<number | null>(null)
  const requestRef = useRef(0)
  const mutationRef = useRef(false)
  const summary = useMemo(() => summarizeTransactions(transactions), [transactions])

  const setActiveLedgerId = useCallback((id: number | null) => {
    ledgerRef.current = id
    requestRef.current++
    setTransactions([])
    setActiveLedgerIdState(id)
  }, [])
  const loadLedgers = useCallback(async () => {
    try {
      const { data, error: err } = await supabase.from('ledgers').select('*').order('created_at', { ascending: false })
      if (err) throw err
      const list = (data || []) as Ledger[]
      setLedgers(list)
      if (!list.some((ledger) => ledger.id === ledgerRef.current)) setActiveLedgerId(list[0]?.id ?? null)
      setError(null)
    } catch (err) { setError(errorMessage(err)) }
    finally { setLoading(false) }
  }, [setActiveLedgerId])
  const loadData = useCallback(async () => {
    const ledgerId = ledgerRef.current
    const request = ++requestRef.current
    if (ledgerId === null) { setTransactions([]); setLoadingTransactions(false); return }
    setLoadingTransactions(true)
    try {
      const all: Transaction[] = []
      // Supabase caps responses; paginate so balances include the full ledger.
      for (let offset = 0; ; offset += 500) {
        const { data, error: err } = await supabase.from('transactions').select('*')
          .eq('ledger_id', ledgerId).order('date', { ascending: false }).order('id', { ascending: false }).range(offset, offset + 499)
        if (request !== requestRef.current) return
        if (err) throw err
        const page = (data || []).map((row) => ({ ...row, amount: Number(row.amount) })) as Transaction[]
        all.push(...page)
        if (page.length < 500) break
      }
      if (request === requestRef.current) { setTransactions(all); setError(null) }
    } catch (err) { if (request === requestRef.current) setError(errorMessage(err)) }
    finally { if (request === requestRef.current) setLoadingTransactions(false) }
  }, [])
  useEffect(() => { void loadLedgers() }, [loadLedgers])
  useEffect(() => { const requests = requestRef; void loadData(); return () => { requests.current++ } }, [activeLedgerId, loadData])
  useEffect(() => {
    const refresh = () => { void loadLedgers(); void loadData() }
    window.addEventListener('lifeos:data-changed', refresh)
    return () => window.removeEventListener('lifeos:data-changed', refresh)
  }, [loadLedgers, loadData])

  const createLedger = useCallback(async (name: string, description: string) => {
    if (mutationRef.current) return null
    if (!name.trim()) { setError('请填写账本名称。'); return null }
    mutationRef.current = true; setSaving(true); setError(null)
    try {
      const { data, error: err } = await supabase.from('ledgers').insert({ name: name.trim(), description: description.trim() }).select('*').single()
      if (err) throw err
      setLedgers((prev) => [data as Ledger, ...prev])
      setActiveLedgerId(data.id as number)
      return data.id as number
    } catch (err) { setError(errorMessage(err)); return null }
    finally { mutationRef.current = false; setSaving(false) }
  }, [setActiveLedgerId])
  const addTransaction = useCallback(async (transaction: {
    type: 'income' | 'expense'; amount: number; category: string; description: string; date: string
  }) => {
    if (mutationRef.current) return false
    if (ledgerRef.current === null) { setError('请先创建一个账本。'); return false }
    if (!validAmount(transaction.amount)) { setError('金额须大于 0，最多两位小数，且不超过 999,999,999.99。'); return false }
    if (!validDate(transaction.date)) { setError('请选择有效日期。'); return false }
    mutationRef.current = true; setSaving(true); setError(null)
    try {
      const { error: err } = await supabase.from('transactions').insert({ ledger_id: ledgerRef.current, ...transaction })
      if (err) throw err
      await loadData()
      return true
    } catch (err) { setError(errorMessage(err)); return false }
    finally { mutationRef.current = false; setSaving(false) }
  }, [loadData])
  const deleteTransaction = useCallback(async (id: number) => {
    if (mutationRef.current) return false
    mutationRef.current = true; setSaving(true); setError(null)
    try {
      const { data, error: err } = await supabase.from('transactions').delete().eq('id', id).select('id')
      if (err) throw err
      if (!data?.length) throw new Error('记录未删除，请刷新后重试。')
      setTransactions((prev) => prev.filter((transaction) => transaction.id !== id))
      return true
    } catch (err) { setError(errorMessage(err)); return false }
    finally { mutationRef.current = false; setSaving(false) }
  }, [])
  return { ledgers, transactions, summary, loading, loadingTransactions, saving, error,
    activeLedgerId, setActiveLedgerId, createLedger, addTransaction, deleteTransaction,
    refresh: async () => { await loadLedgers(); await loadData() } }
}
