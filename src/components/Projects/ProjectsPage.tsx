import { useState, useEffect, useCallback, useRef } from 'react'
import { supabase } from '../../lib/supabase'
import { errorMessage, localDate } from '../../lib/daily-workflows'
import type { Project, Task, TaskLog } from '../../types'
import SoftIcon from '../SoftIcon'
import { EmptyState, fieldClass, Notice, Panel, primaryClass, secondaryClass, WorkflowHeader } from '../WorkflowUI'

const statuses = { todo: '待开始', in_progress: '进行中', done: '已完成' }
const priorities = { low: '从容安排', medium: '按计划推进', high: '优先处理' }

export default function ProjectsPage() {
  const [projects, setProjects] = useState<Project[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [logs, setLogs] = useState<Record<number, TaskLog[]>>({})
  const [loading, setLoading] = useState(true)
  const [tasksLoading, setTasksLoading] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [activeProjectId, setActiveProjectId] = useState<number | null>(null)
  const [showNewProject, setShowNewProject] = useState(false)
  const [projName, setProjName] = useState('')
  const [projDesc, setProjDesc] = useState('')
  const [showNewTask, setShowNewTask] = useState(false)
  const [taskTitle, setTaskTitle] = useState('')
  const [taskDesc, setTaskDesc] = useState('')
  const [taskPriority, setTaskPriority] = useState<Task['priority']>('medium')
  const [taskDue, setTaskDue] = useState('')
  const [editingTask, setEditingTask] = useState<number | null>(null)
  const [editProgress, setEditProgress] = useState(0)
  const [editLog, setEditLog] = useState('')
  const [filter, setFilter] = useState<'all' | Task['status']>('all')
  const mutation = useRef(false)
  const projectRequest = useRef(0)
  const taskRequest = useRef(0)
  const selected = useRef<number | null>(null)
  const displayedProject = useRef<number | null>(null)
  const invalidateRequests = useCallback(() => { projectRequest.current++; taskRequest.current++ }, [])

  const loadProjects = useCallback(async () => {
    const version = ++projectRequest.current
    setLoading(true)
    try {
      const { data, error: issue } = await supabase.from('projects').select('*').order('created_at', { ascending: false })
      if (issue) throw issue
      if (version !== projectRequest.current) return
      const rows = (data || []) as Project[]
      setProjects(rows)
      setActiveProjectId(previous => rows.some(project => project.id === previous) ? previous : rows[0]?.id ?? null)
    } catch (issue) { if (version === projectRequest.current) setError(`计划加载失败：${errorMessage(issue)}`) }
    finally { if (version === projectRequest.current) setLoading(false) }
  }, [])

  const loadTasks = useCallback(async (projectId: number | null) => {
    const version = ++taskRequest.current
    if (!projectId) { setTasks([]); setTasksLoading(false); return }
    setTasksLoading(true)
    try {
      const { data, error: issue } = await supabase.from('tasks').select('*').eq('project_id', projectId).order('created_at', { ascending: true })
      if (issue) throw issue
      if (version === taskRequest.current && selected.current === projectId) setTasks((data || []) as Task[])
    } catch (issue) { if (version === taskRequest.current) setError(`任务加载失败：${errorMessage(issue)}`) }
    finally { if (version === taskRequest.current) setTasksLoading(false) }
  }, [])

  const loadLogs = useCallback(async (taskId: number) => {
    const { data, error: issue } = await supabase.from('task_logs').select('*').eq('task_id', taskId).order('created_at', { ascending: false }).limit(20)
    if (issue) { setError(`日志加载失败：${errorMessage(issue)}`); return }
    setLogs(previous => ({ ...previous, [taskId]: (data || []) as TaskLog[] }))
  }, [])

  useEffect(() => {
    const refresh = () => { void loadProjects(); void loadTasks(selected.current) }
    refresh(); window.addEventListener('lifeos:data-changed', refresh)
    return () => { invalidateRequests(); window.removeEventListener('lifeos:data-changed', refresh) }
  }, [loadProjects, loadTasks, invalidateRequests])
  useEffect(() => {
    selected.current = activeProjectId
    if (displayedProject.current !== activeProjectId) {
      displayedProject.current = activeProjectId
      setTasks([]); setEditingTask(null); setShowNewTask(false); setFilter('all')
      setTaskTitle(''); setTaskDesc(''); setTaskDue(''); setTaskPriority('medium')
    }
    void loadTasks(activeProjectId)
  }, [activeProjectId, loadTasks])

  const mutate = async (action: () => Promise<void>) => {
    if (mutation.current) return
    mutation.current = true; setBusy(true); setError('')
    try { await action() }
    catch (issue) { setError(`操作没有完成，输入仍保留：${errorMessage(issue)}`) }
    finally { mutation.current = false; setBusy(false) }
  }
  const createProject = () => mutate(async () => {
    if (!projName.trim()) return
    const { data, error: issue } = await supabase.from('projects').insert({ name: projName.trim(), description: projDesc.trim() }).select('*').single()
    if (issue) throw issue
    setProjects(previous => [data as Project, ...previous]); setActiveProjectId(data.id)
    setProjName(''); setProjDesc(''); setShowNewProject(false)
  })
  const createTask = () => mutate(async () => {
    if (!taskTitle.trim() || !activeProjectId) return
    const { data, error: issue } = await supabase.from('tasks').insert({ project_id: activeProjectId, title: taskTitle.trim(), description: taskDesc.trim(), priority: taskPriority, due_date: taskDue || null }).select('*').single()
    if (issue) throw issue
    setTasks(previous => [...previous, data as Task]); setTaskTitle(''); setTaskDesc(''); setTaskDue(''); setTaskPriority('medium'); setShowNewTask(false)
  })
  const updateProgress = (task: Task, progress: number, logText: string) => mutate(async () => {
    const status = progress >= 100 ? 'done' : progress > 0 ? 'in_progress' : 'todo'
    const { data, error: issue } = await supabase.from('tasks').update({ progress, status, updated_at: new Date().toISOString() }).eq('id', task.id).select('*').single()
    if (issue) throw issue
    setTasks(previous => previous.map(item => item.id === task.id ? data as Task : item))
    if (logText.trim()) {
      const { error: logError } = await supabase.from('task_logs').insert({ task_id: task.id, content: logText.trim(), progress_before: task.progress, progress_after: progress })
      if (logError) { setError(`进度已保存，说明尚未保存；请保留说明并再次保存：${errorMessage(logError)}`); return }
    }
    setEditingTask(null); setEditLog(''); await loadLogs(task.id)
  })
  const deleteTask = (task: Task) => {
    if (!window.confirm(`删除任务“${task.title}”及其进度日志？此操作无法撤销。`)) return
    void mutate(async () => {
      const { error: issue } = await supabase.from('tasks').delete().eq('id', task.id).select('id').single()
      if (issue) throw issue
      setTasks(previous => previous.filter(item => item.id !== task.id)); setEditingTask(null)
    })
  }
  const active = projects.find(project => project.id === activeProjectId)
  const done = tasks.filter(task => task.status === 'done').length
  const visible = tasks.filter(task => filter === 'all' || task.status === filter)

  return <div className="page-enter flex h-full min-h-0 flex-col">
    <WorkflowHeader eyebrow="ONE STEP AT A TIME" title="我的计划" description="把大愿望，拆成今天能做到的一小步。" action={<button disabled={busy} onClick={() => setShowNewProject(!showNewProject)} className={primaryClass}>+ 新建计划</button>} />
    <div className="min-h-0 flex-1 overflow-y-auto"><div className="mx-auto max-w-3xl space-y-5 px-4 pb-10 md:px-8">
      {error && <Notice retry={() => { setError(''); void loadProjects(); void loadTasks(activeProjectId) }}>{error}</Notice>}
      {showNewProject && <Panel><form onSubmit={event => { event.preventDefault(); void createProject() }}><fieldset disabled={busy} className="space-y-4"><h2 className="font-medium">一个新的开始</h2><label className="block space-y-2 text-xs text-app-textDim"><span>计划名称</span><input autoFocus required maxLength={100} value={projName} onChange={event => setProjName(event.target.value)} placeholder="例如：读完一直想读的书" className={fieldClass} /></label><label className="block space-y-2 text-xs text-app-textDim"><span>描述 · 可选</span><input maxLength={1000} value={projDesc} onChange={event => setProjDesc(event.target.value)} placeholder="这个计划对你的意义" className={fieldClass} /></label><div className="flex justify-end gap-2"><button type="button" className={secondaryClass} onClick={() => setShowNewProject(false)}>暂时收起</button><button type="submit" disabled={!projName.trim() || busy} className={primaryClass}>{busy ? '创建中…' : '创建计划'}</button></div></fieldset></form></Panel>}
      {projects.length > 0 && <div aria-label="选择计划" className="flex gap-2 overflow-x-auto py-2">{projects.map(project => <button key={project.id} disabled={busy} aria-pressed={activeProjectId === project.id} onClick={() => {
        if (activeProjectId === project.id) return
        if (((showNewTask && (taskTitle || taskDesc)) || editingTask !== null) && !window.confirm('当前任务的编辑尚未保存，确定切换计划吗？')) return
        selected.current = project.id; setActiveProjectId(project.id)
      }} className={`shrink-0 rounded-full px-5 py-2.5 text-sm ${activeProjectId === project.id ? 'bg-app-accent text-white' : 'bg-app-surfaceAlt text-app-textDim'}`}>{project.name}</button>)}</div>}
      {active && <>
        <Panel><div className="flex items-start justify-between gap-4"><div className="min-w-0"><h2 className="break-words text-xl font-medium">{active.name}</h2>{active.description && <p className="mt-2 break-words text-sm leading-relaxed text-app-textDim">{active.description}</p>}</div><span className="shrink-0 rounded-full bg-app-surfaceAlt px-3 py-1.5 text-xs text-app-textDim">{tasksLoading ? '加载中' : `${done} / ${tasks.length} 完成`}</span></div><div className="mt-5 h-1.5 overflow-hidden rounded-full bg-app-bg" role="progressbar" aria-label="计划完成进度" aria-valuemin={0} aria-valuemax={tasks.length || 1} aria-valuenow={done}><div className="h-full origin-left rounded-full bg-app-accent" style={{ transform: `scaleX(${tasks.length ? done / tasks.length : 0})` }} /></div></Panel>
        <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex flex-wrap gap-1">{(['all', 'todo', 'in_progress', 'done'] as const).map(status => <button key={status} onClick={() => setFilter(status)} aria-pressed={filter === status} className={`rounded-full px-3 py-2 text-xs ${filter === status ? 'bg-app-surfaceAlt text-app-text' : 'text-app-textDim'}`}>{status === 'all' ? '全部' : statuses[status]}</button>)}</div><button disabled={busy} onClick={() => setShowNewTask(!showNewTask)} className={secondaryClass}>+ 添加任务</button></div>
      </>}
      {showNewTask && active && <Panel><form onSubmit={event => { event.preventDefault(); void createTask() }}><fieldset disabled={busy} className="space-y-4"><h2 className="font-medium">下一步，做什么？</h2><label className="block space-y-2 text-xs text-app-textDim"><span>任务名称</span><input autoFocus required maxLength={200} value={taskTitle} onChange={event => setTaskTitle(event.target.value)} placeholder="一个具体、可以开始的行动" className={fieldClass} /></label><label className="block space-y-2 text-xs text-app-textDim"><span>补充说明 · 可选</span><input maxLength={2000} value={taskDesc} onChange={event => setTaskDesc(event.target.value)} className={fieldClass} /></label><div className="grid gap-3 sm:grid-cols-2"><label className="space-y-2 text-xs text-app-textDim"><span>优先级</span><select value={taskPriority} onChange={event => setTaskPriority(event.target.value as Task['priority'])} className={fieldClass}>{Object.entries(priorities).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label className="space-y-2 text-xs text-app-textDim"><span>截止日期 · 可选</span><input type="date" value={taskDue} onChange={event => setTaskDue(event.target.value)} className={fieldClass} /></label></div><div className="flex justify-end gap-2"><button type="button" onClick={() => setShowNewTask(false)} className={secondaryClass}>暂时收起</button><button type="submit" disabled={busy || !taskTitle.trim()} className={primaryClass}>{busy ? '添加中…' : '添加任务'}</button></div></fieldset></form></Panel>}
      {tasksLoading || loading ? <p role="status" className="py-8 text-center text-sm text-app-textDim">正在整理计划…</p> : visible.map(task => <Panel key={task.id}><article>
        <div className="flex items-start gap-3"><button disabled={busy} aria-label={task.status === 'done' ? `重新打开 ${task.title}` : `完成 ${task.title}`} aria-pressed={task.status === 'done'} onClick={() => void updateProgress(task, task.status === 'done' ? 0 : 100, '')} className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full ring-1 ring-app-accent/40 ${task.status === 'done' ? 'bg-app-accent text-white' : 'bg-app-bg text-app-accent'}`}>{task.status === 'done' ? '✓' : ''}</button><div className="min-w-0 flex-1"><h3 className={`break-words text-sm font-medium ${task.status === 'done' ? 'text-app-textDim line-through' : ''}`}>{task.title}</h3>{task.description && <p className="mt-2 break-words text-xs leading-relaxed text-app-textDim">{task.description}</p>}<div className="mt-3 flex flex-wrap gap-2 text-xs text-app-textDim"><span>{statuses[task.status]}</span><span>·</span><span>{priorities[task.priority]}</span>{task.due_date && <span className={task.due_date < localDate() && task.status !== 'done' ? 'font-medium text-app-accent' : ''}>{task.due_date < localDate() && task.status !== 'done' ? '已逾期 · ' : '截止 '}{task.due_date}</span>}</div></div><button disabled={busy} onClick={() => deleteTask(task)} aria-label={`删除 ${task.title}`} className="rounded-lg px-2 py-2 text-xs text-app-textDim">删除</button></div>
        <div className="mt-5 flex items-center gap-3"><div className="h-1.5 flex-1 overflow-hidden rounded-full bg-app-bg" role="progressbar" aria-label={`${task.title}进度`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={task.progress}><div className="h-full origin-left rounded-full bg-app-accent" style={{ transform: `scaleX(${task.progress / 100})` }} /></div><span className="text-xs text-app-textDim">{task.progress}%</span><button disabled={busy} onClick={() => { setEditingTask(task.id); setEditProgress(task.progress); setEditLog('') }} className="rounded-full bg-app-surfaceAlt px-3 py-2 text-xs text-app-textDim">更新进度</button></div>
        {editingTask === task.id && <form onSubmit={event => { event.preventDefault(); void updateProgress(task, editProgress, editLog) }} className="mt-4 rounded-2xl bg-app-bg p-4"><fieldset disabled={busy} className="space-y-3"><label className="flex items-center gap-3 text-xs text-app-textDim"><span>进度</span><input aria-label="完成百分比" type="range" min={0} max={100} value={editProgress} onChange={event => setEditProgress(Number(event.target.value))} className="min-w-0 flex-1 accent-app-accent" /><span>{editProgress}%</span></label><input aria-label="进度说明" maxLength={2000} value={editLog} onChange={event => setEditLog(event.target.value)} placeholder="记录这一步的进展 · 可选" className={fieldClass} /><div className="flex justify-end gap-2"><button type="button" onClick={() => setEditingTask(null)} className={secondaryClass}>取消</button><button type="submit" className={primaryClass}>{busy ? '保存中…' : '保存进度'}</button></div></fieldset></form>}
        {logs[task.id] ? <div className="mt-4 space-y-2">{logs[task.id].slice(0, 3).map(log => <p key={log.id} className="break-words text-xs leading-relaxed text-app-textDim"><span className="mr-2 text-app-textMuted">{log.progress_before}% → {log.progress_after}%</span>{log.content}</p>)}{!logs[task.id].length && <p className="text-xs text-app-textMuted">还没有进度说明。</p>}</div> : <button disabled={busy} onClick={() => void loadLogs(task.id)} className="mt-3 py-1 text-xs text-app-textDim">查看最近进展</button>}
      </article></Panel>)}
      {!loading && !tasksLoading && !visible.length && <EmptyState symbol={<SoftIcon name="projects" />} title={!active ? '给愿望一个开始的地方' : filter !== 'all' ? '这里暂时没有任务' : '下一小步，由你决定'}>{!active ? '先建一个计划，再把它拆成轻松可做的小任务。' : filter !== 'all' ? '换个分类，看看其他任务。' : '添加第一件想完成的事，不必一次安排好所有。'}</EmptyState>}
    </div></div>
  </div>
}
