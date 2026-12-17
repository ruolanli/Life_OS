export function localDate(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  if (error && typeof error === 'object' && 'message' in error) return String(error.message)
  return '连接暂时中断，请稍后重试。'
}

export interface FocusTimer {
  id: string
  task: string
  duration: number
  remaining: number
  startedAt: string
  deadline: number | null
  status: 'running' | 'paused' | 'pending'
  outcome?: 'completed' | 'interrupted'
  endedAt?: string
}

export function remainingSeconds(timer: FocusTimer, now = Date.now()): number {
  return timer.status === 'running' && timer.deadline !== null
    ? Math.max(0, Math.min(timer.duration, Math.ceil((timer.deadline - now) / 1000)))
    : timer.remaining
}

export function parseFocusTimer(raw: string | null): FocusTimer | null {
  if (!raw) return null
  try {
    const timer = JSON.parse(raw) as FocusTimer
    if (!timer || typeof timer.id !== 'string' || !timer.id || typeof timer.task !== 'string' || !timer.task.trim()
      || !Number.isFinite(timer.duration) || timer.duration < 60 || timer.duration > 86400
      || !Number.isFinite(timer.remaining) || timer.remaining < 0 || timer.remaining > timer.duration
      || !['running', 'paused', 'pending'].includes(timer.status)
      || !Number.isFinite(Date.parse(timer.startedAt))
      || (timer.status === 'running' && (typeof timer.deadline !== 'number' || !Number.isFinite(timer.deadline)))
      || (timer.status === 'pending' && (!['completed', 'interrupted'].includes(timer.outcome || '') || !Number.isFinite(Date.parse(timer.endedAt || ''))))) return null
    return timer
  } catch { return null }
}
