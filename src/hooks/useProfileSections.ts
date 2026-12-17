import { useState, useEffect, useCallback, useRef } from 'react'
import { supabase } from '../lib/supabase'
import { errorMessage } from '../lib/finance-utils'
import type { ProfileSection, ProfileField, ProfileHistoryEntry } from '../types'

export function useProfileSections() {
  const [sections, setSections] = useState<ProfileSection[]>([])
  const [fields, setFields] = useState<Record<number, ProfileField[]>>({})
  const [history, setHistory] = useState<Record<number, ProfileHistoryEntry[]>>({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const savingRef = useRef(false)
  const loadSections = useCallback(async () => {
    const { data, error: err } = await supabase.from('profile_sections').select('*').order('created_at', { ascending: true })
    if (err) throw err
    setSections((data || []) as ProfileSection[])
  }, [])
  const loadFields = useCallback(async () => {
    const { data, error: err } = await supabase.from('profile_fields').select('*').order('key', { ascending: true })
    if (err) throw err
    const map: Record<number, ProfileField[]> = {}
    for (const field of (data || []) as ProfileField[]) (map[field.section_id] ||= []).push(field)
    setFields(map)
  }, [])
  const refresh = useCallback(async () => {
    try { await Promise.all([loadSections(), loadFields()]); setError(null) }
    catch (err) { setError(errorMessage(err)) }
    finally { setLoading(false) }
  }, [loadSections, loadFields])
  useEffect(() => {
    void refresh()
    const reload = () => { void refresh() }
    window.addEventListener('lifeos:data-changed', reload)
    return () => window.removeEventListener('lifeos:data-changed', reload)
  }, [refresh])
  const loadHistory = useCallback(async (sectionId: number) => {
    try {
      const { data, error: err } = await supabase.from('profile_history').select('*').eq('section_id', sectionId)
        .order('created_at', { ascending: false }).limit(30)
      if (err) throw err
      setHistory((prev) => ({ ...prev, [sectionId]: (data || []) as ProfileHistoryEntry[] }))
    } catch (err) { setError(errorMessage(err)) }
  }, [])
  const createSection = useCallback(async (name: string, icon: string) => {
    if (savingRef.current) return null
    if (!name.trim()) { setError('请填写板块名称。'); return null }
    savingRef.current = true; setSaving(true); setError(null)
    try {
      const { data, error: err } = await supabase.from('profile_sections').insert({ name: name.trim(), icon: icon.trim() || '📋' }).select('*').single()
      if (err) throw err
      setSections((prev) => [...prev, data as ProfileSection])
      return data as ProfileSection
    } catch (err) { setError(errorMessage(err)); return null }
    finally { savingRef.current = false; setSaving(false) }
  }, [])
  const updateField = useCallback(async (sectionId: number, key: string, value: string, fieldId?: number) => {
    if (savingRef.current) return false
    if (!key.trim()) { setError('请填写字段名称。'); return false }
    savingRef.current = true; setSaving(true); setError(null)
    try {
      // Updating by ID permits renaming without silently creating another field.
      const query = fieldId === undefined
        ? supabase.from('profile_fields').insert({ section_id: sectionId, key: key.trim(), value: value.trim() })
        : supabase.from('profile_fields').update({ key: key.trim(), value: value.trim(), updated_at: new Date().toISOString() }).eq('id', fieldId).eq('section_id', sectionId)
      const { data, error: err } = await query.select('*').single()
      if (err) throw err
      setFields((prev) => ({ ...prev, [sectionId]: [...(prev[sectionId] || []).filter((field) => field.id !== data.id), data as ProfileField] }))
      const { error: historyError } = await supabase.from('profile_history').insert({ section_id: sectionId, content: `${key.trim()}: ${value.trim()}` })
      if (historyError) setError('字段已保存，但变更记录写入失败。')
      else await loadHistory(sectionId)
      return true
    } catch (err) { setError(errorMessage(err)); return false }
    finally { savingRef.current = false; setSaving(false) }
  }, [loadHistory])
  const deleteSection = useCallback(async (id: number) => {
    if (savingRef.current) return false
    savingRef.current = true; setSaving(true); setError(null)
    try {
      const { data, error: err } = await supabase.from('profile_sections').delete().eq('id', id).select('id')
      if (err) throw err
      if (!data?.length) throw new Error('板块未删除，请刷新后重试。')
      setSections((prev) => prev.filter((section) => section.id !== id))
      setFields((prev) => { const next = { ...prev }; delete next[id]; return next })
      setHistory((prev) => { const next = { ...prev }; delete next[id]; return next })
      return true
    } catch (err) { setError(errorMessage(err)); return false }
    finally { savingRef.current = false; setSaving(false) }
  }, [])
  const deleteField = useCallback(async (fieldId: number) => {
    if (savingRef.current) return false
    savingRef.current = true; setSaving(true); setError(null)
    try {
      const { data, error: err } = await supabase.from('profile_fields').delete().eq('id', fieldId).select('id')
      if (err) throw err
      if (!data?.length) throw new Error('字段未删除，请刷新后重试。')
      setFields((prev) => Object.fromEntries(Object.entries(prev).map(([section, values]) => [section, values.filter((field) => field.id !== fieldId)])))
      return true
    } catch (err) { setError(errorMessage(err)); return false }
    finally { savingRef.current = false; setSaving(false) }
  }, [])
  return { sections, fields, history, loading, saving, error, loadHistory, createSection, updateField, deleteSection, deleteField, refresh }
}
