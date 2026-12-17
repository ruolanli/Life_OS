import { useState, useEffect, useCallback, useRef } from 'react'
import { supabase, storageScope } from '../../lib/supabase'
import { errorMessage, localDate, parseFocusTimer, remainingSeconds, type FocusTimer } from '../../lib/daily-workflows'
import type { PomodoroSession } from '../../types'
import SoftIcon from '../SoftIcon'
import { EmptyState, fieldClass, Notice, Panel, primaryClass, secondaryClass, WorkflowHeader } from '../WorkflowUI'

const STORAGE_KEY = `lifeos-focus-v2:${storageScope}`
const presets = [15, 25, 30, 45, 60]
const readTimer = () => { try { return parseFocusTimer(localStorage.getItem(STORAGE_KEY)) } catch { return null } }
const formatTime = (seconds: number) => `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`

export default function PomodoroPage() {
  const [sessions, setSessions] = useState<PomodoroSession[]>([])
  const [todaySessions, setTodaySessions] = useState<PomodoroSession[]>([])
  const [loading, setLoading] = useState(true)
  const [taskName, setTaskName] = useState('')
  const [duration, setDuration] = useState(25 * 60)
  const [timer, setTimer] = useState<FocusTimer | null>(readTimer)
  const [now, setNow] = useState(Date.now)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [storageError, setStorageError] = useState('')
  const [notice, setNotice] = useState('')
  const savingRef = useRef(false)
  const automaticAttempt = useRef<string | null>(null)
  const historyVersion = useRef(0)
  const invalidateRequests = useCallback(() => { historyVersion.current++ }, [])
  const date = localDate(new Date(now))

  const commit = useCallback((next: FocusTimer | null) => {
    try {
      if (next) localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
      else localStorage.removeItem(STORAGE_KEY)
      setStorageError('')
    } catch { setStorageError('浏览器暂时不能保存计时状态，请保持此页面打开。') }
    setTimer(next); setNow(Date.now())
  }, [])

  const loadHistory = useCallback(async () => {
    const version = ++historyVersion.current
    setLoading(true)
    const start = new Date(); start.setHours(0, 0, 0, 0)
    const end = new Date(start); end.setDate(end.getDate() + 1)
    try {
      const [recent, today] = await Promise.all([
        supabase.from('pomodoro_sessions').select('*').order('ended_at', { ascending: false }).limit(50),
        supabase.from('pomodoro_sessions').select('*').gte('ended_at', start.toISOString()).lt('ended_at', end.toISOString()),
      ])
      if (recent.error) throw recent.error
      if (today.error) throw today.error
      if (version !== historyVersion.current) return
      setSessions((recent.data || []) as PomodoroSession[]); setTodaySessions((today.data || []) as PomodoroSession[])
      setError(previous => previous.startsWith('专注记录加载失败：') ? '' : previous)
    } catch (issue) { if (version === historyVersion.current) setError(`专注记录加载失败：${errorMessage(issue)}`) }
    finally { if (version === historyVersion.current) setLoading(false) }
  }, [])

  useEffect(() => {
    const refresh = () => { void loadHistory() }
    refresh(); window.addEventListener('lifeos:data-changed', refresh)
    return () => { invalidateRequests(); window.removeEventListener('lifeos:data-changed', refresh) }
  }, [loadHistory, date, invalidateRequests])
  useEffect(() => {
    const sync = (event: StorageEvent) => { if (event.key === STORAGE_KEY) { setTimer(parseFocusTimer(event.newValue)); setNow(Date.now()) } }
    // Activity may suspend effects while hidden; read the latest state when shown.
    try { setTimer(parseFocusTimer(localStorage.getItem(STORAGE_KEY))) }
    catch { setStorageError('浏览器暂时不能保存计时状态，请保持此页面打开。') }
    setNow(Date.now())
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])
  useEffect(() => {
    const refresh = () => setNow(Date.now())
    const interval = window.setInterval(refresh, 1000)
    document.addEventListener('visibilitychange', refresh)
    return () => { window.clearInterval(interval); document.removeEventListener('visibilitychange', refresh) }
  }, [])

  const saveSession = useCallback(async (pending: FocusTimer) => {
    if (savingRef.current || pending.status !== 'pending') return
    savingRef.current = true; setSaving(true); setError('')
    try {
      const { error: issue } = await supabase.from('pomodoro_sessions').upsert({
        client_id: pending.id, task_name: pending.task,
        duration_minutes: Math.floor((pending.duration - pending.remaining) / 60),
        status: pending.outcome, started_at: pending.startedAt, ended_at: pending.endedAt,
      }, { onConflict: 'client_id' }).select('id').single()
      if (issue) throw issue
      const stored = readTimer()
      if (!stored || stored.id === pending.id) commit(null)
      else setTimer(stored)
      setTaskName(''); setNotice(pending.outcome === 'completed' ? '这一段专注已记录。给自己一点休息时间吧。' : '已记录这次专注，休息好了再出发。')
      await loadHistory()
    } catch (issue) { setError(`专注已结束，但记录尚未保存。可重试保存：${errorMessage(issue)}`) }
    finally { savingRef.current = false; setSaving(false) }
  }, [commit, loadHistory])

  const remaining = timer ? remainingSeconds(timer, now) : duration
  useEffect(() => {
    if (timer?.status === 'running' && remaining === 0) {
      commit({ ...timer, status: 'pending', outcome: 'completed', remaining: 0, endedAt: new Date(timer.deadline!).toISOString(), deadline: null })
    }
  }, [timer, remaining, commit])
  useEffect(() => {
    if (timer?.status !== 'pending' || automaticAttempt.current === timer.id) return
    automaticAttempt.current = timer.id
    void saveSession(timer)
  }, [timer, saveSession])

  const start = () => {
    if (timer || !taskName.trim()) return
    const existing = readTimer()
    if (existing) { setTimer(existing); setNotice('已恢复另一个页面中的专注。'); return }
    const instant = Date.now()
    automaticAttempt.current = null; setNotice(''); setError('')
    commit({ id: crypto.randomUUID(), task: taskName.trim(), duration, remaining: duration, startedAt: new Date(instant).toISOString(), deadline: instant + duration * 1000, status: 'running' })
  }
  const togglePause = () => {
    if (!timer || timer.status === 'pending') return
    const left = remainingSeconds(timer)
    if (left <= 0) { commit({ ...timer, status: 'pending', remaining: 0, deadline: null, outcome: 'completed', endedAt: new Date(timer.deadline || Date.now()).toISOString() }); return }
    commit({ ...timer, remaining: left, status: timer.status === 'running' ? 'paused' : 'running', deadline: timer.status === 'running' ? null : Date.now() + left * 1000 })
  }
  const finishEarly = () => {
    if (!timer || savingRef.current || timer.status === 'pending') return
    if (!window.confirm('结束本次专注？已专注的完整分钟会保留。')) return
    const left = remainingSeconds(timer)
    if (timer.duration - left < 60) { commit(null); setNotice('本次不足一分钟，未计入专注记录。'); return }
    commit({ ...timer, remaining: left, status: 'pending', outcome: left === 0 ? 'completed' : 'interrupted', endedAt: new Date(left === 0 && timer.deadline ? timer.deadline : Date.now()).toISOString(), deadline: null })
  }
  const total = timer?.duration || duration
  const progress = Math.max(0, Math.min(1, (total - remaining) / total))
  const todayMinutes = todaySessions.reduce((sum, session) => sum + session.duration_minutes, 0)
  const todayCount = todaySessions.filter(session => session.status === 'completed').length
  const statusLabel = !timer ? '留一段时间给自己' : timer.status === 'running' ? '正在专注' : timer.status === 'paused' ? '休息一下，随时继续' : saving ? '正在保存这份努力' : '等待保存'

  return <div className="page-enter flex h-full min-h-0 flex-col">
    <WorkflowHeader eyebrow="A LITTLE TIME, ALL YOURS" title="专注时光" description="放下其他事情，这一刻，只做一件小事。" />
    <div className="min-h-0 flex-1 overflow-y-auto"><div className="mx-auto max-w-2xl space-y-6 px-4 pb-10 md:px-8">
      {error && <Notice retry={() => timer?.status === 'pending' ? void saveSession(timer) : void loadHistory()}>{error}</Notice>}
      {storageError && <Notice>{storageError}</Notice>}
      {notice && <p role="status" className="rounded-2xl bg-app-surfaceAlt px-4 py-3 text-sm leading-relaxed text-app-textDim">{notice}</p>}
      <Panel><div className="flex flex-col items-center py-3">
        <div className="relative mb-6 h-56 w-56 sm:h-64 sm:w-64">
          <svg className="h-full w-full -rotate-90" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="45" fill="none" stroke="currentColor" className="text-app-border/50" strokeWidth="2" /><circle cx="50" cy="50" r="45" fill="none" stroke="currentColor" className="text-app-accent" strokeWidth="2.5" strokeLinecap="round" strokeDasharray={2 * Math.PI * 45} strokeDashoffset={2 * Math.PI * 45 * (1 - progress)} /></svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center"><span className="mb-3 text-[10px] tracking-[.22em] text-app-textMuted">FOCUS ON NOW</span><span role="timer" aria-label="剩余专注时间" className="text-5xl font-light tracking-tight text-app-text tabular-nums">{formatTime(remaining)}</span><span className="mt-3 text-xs text-app-textDim">{statusLabel}</span></div>
        </div>
        {timer ? <p className="mb-6 max-w-full break-words text-center text-base font-medium">{timer.task}</p> : <><div aria-label="专注时长" className="mb-5 flex flex-wrap justify-center gap-2">{presets.map(minutes => <button key={minutes} aria-pressed={duration === minutes * 60} onClick={() => setDuration(minutes * 60)} className={`rounded-full px-4 py-2.5 text-xs ${duration === minutes * 60 ? 'bg-app-accent text-white' : 'bg-app-surfaceAlt text-app-textDim'}`}>{minutes} 分</button>)}</div><label className="mb-4 w-full space-y-2 text-xs text-app-textDim"><span>这段时间，想做什么？</span><input value={taskName} onChange={event => setTaskName(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) start() }} maxLength={200} placeholder="读几页书，或推进一个小任务" className={fieldClass} /></label></>}
        {!timer ? <button disabled={!taskName.trim()} onClick={start} className={`${primaryClass} w-full`}><SoftIcon name="pomodoro" />开始专注</button> : timer.status === 'pending' ? <button disabled={saving} onClick={() => void saveSession(timer)} className={`${primaryClass} w-full`}>{saving ? '保存中…' : '重试保存记录'}</button> : <div className="flex w-full gap-3"><button onClick={togglePause} className={`${primaryClass} flex-1`}>{timer.status === 'running' ? '暂停一下' : '继续专注'}</button><button onClick={finishEarly} className={secondaryClass}>结束</button></div>}
        <p className="mt-4 text-center text-xs leading-relaxed text-app-textMuted">{timer ? '切换页面或刷新后，可以接着这段专注。' : '不必做到完美，开始就已经很好。'}</p>
      </div></Panel>
      <div className="grid grid-cols-2 gap-4"><Panel><p className="text-3xl font-light tabular-nums">{todayCount}<span className="ml-2 text-xs text-app-textDim">次</span></p><p className="mt-2 text-xs text-app-textDim">今日完成</p></Panel><Panel><p className="text-3xl font-light tabular-nums">{todayMinutes}<span className="ml-2 text-xs text-app-textDim">分钟</span></p><p className="mt-2 text-xs text-app-textDim">今日专注 · 含中途结束</p></Panel></div>
      <div className="flex items-center justify-between"><h2 className="text-sm font-medium">专注的足迹</h2><span className="text-xs text-app-textMuted">最近 50 次</span></div>
      {loading && <p role="status" className="text-center text-sm text-app-textDim">正在整理记录…</p>}
      {sessions.length > 0 ? <Panel><div className="divide-y divide-app-border/50">{sessions.map(session => <div key={session.id} className="flex items-center justify-between gap-4 py-4 first:pt-0 last:pb-0"><div className="min-w-0"><p className="break-words text-sm font-medium">{session.task_name}</p><p className="mt-2 text-xs text-app-textDim">{new Date(session.ended_at).toLocaleString('zh-CN', { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' })} · {session.status === 'interrupted' ? '中途结束' : '已完成'}</p></div><p className="shrink-0 text-sm text-app-textDim">{session.duration_minutes} 分钟</p></div>)}</div></Panel> : !loading && <EmptyState symbol={<SoftIcon name="pomodoro" />} title="专注，会慢慢积累">完成第一段专注后，你付出的时间会留在这里。</EmptyState>}
    </div></div>
  </div>
}
