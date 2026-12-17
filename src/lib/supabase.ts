import { createClient } from '@supabase/supabase-js'
import { desktop, localData } from './desktop'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim() || ''
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() || ''

export const isConfigured = /^https?:\/\//.test(supabaseUrl) && Boolean(supabaseKey)
export const storageScope = desktop ? 'desktop' : supabaseUrl.replace(/^https?:\/\//, '').replace(/[^a-zA-Z0-9.-]/g, '_') || 'unconfigured'

// A missing environment must show setup guidance rather than crash at import time.
const cloud = createClient(
  isConfigured ? supabaseUrl : 'https://unconfigured.invalid',
  supabaseKey || 'unconfigured',
  { global: { fetch: (input, init) => fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(20_000) }) } },
)

export const supabase = desktop ? localData as unknown as typeof cloud : cloud
