import { useState, useEffect, useCallback, useRef } from 'react'
import { supabase } from '../lib/supabase'
import { errorMessage, notifyDataChanged } from '../lib/finance-utils'
import type { Profile } from '../types'

const defaultProfile: Profile = { height: null, weight: null, bust: null, waist: null, hip: null, avatar: '', notes: '' }

export function useProfile() {
  const [profile, setProfile] = useState<Profile>(defaultProfile)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const requestRef = useRef(0)
  const savingRef = useRef(false)
  const fetchProfile = useCallback(async () => {
    const request = ++requestRef.current
    try {
      const { data, error: err } = await supabase.from('personal_info').select('*').eq('id', 1).maybeSingle()
      if (request !== requestRef.current) return
      if (err) throw err
      setProfile({ ...defaultProfile, ...(data || {}) } as Profile)
      setError(null)
    } catch (err) { if (request === requestRef.current) setError(errorMessage(err)) }
    finally { if (request === requestRef.current) setLoading(false) }
  }, [])
  useEffect(() => {
    const requests = requestRef
    void fetchProfile()
    const refresh = () => { void fetchProfile() }
    window.addEventListener('lifeos:data-changed', refresh)
    return () => { requests.current++; window.removeEventListener('lifeos:data-changed', refresh) }
  }, [fetchProfile])

  const updateProfile = useCallback(async (updates: Partial<Profile>) => {
    if (savingRef.current) return false
    for (const key of ['height', 'weight', 'bust', 'waist', 'hip'] as const) {
      const value = updates[key]
      if (value !== undefined && value !== null && (!Number.isFinite(value) || value <= 0 || value > 1000)) {
        setError('身体数据请填写 0 到 1000 之间的数值，或留空。'); return false
      }
    }
    savingRef.current = true; setSaving(true); setError(null); requestRef.current++
    try {
      const { data, error: err } = await supabase.from('personal_info')
        .upsert({ id: 1, ...updates, updated_at: new Date().toISOString() }).select('*').single()
      if (err) throw err
      setProfile({ ...defaultProfile, ...data } as Profile)
      notifyDataChanged()
      return true
    } catch (err) { setError(errorMessage(err)); return false }
    finally { savingRef.current = false; setSaving(false) }
  }, [])
  return { profile, loading, saving, error, updateProfile, refresh: fetchProfile }
}
