import { useState, useEffect, useCallback, useRef } from 'react'
import { supabase } from '../../lib/supabase'
import { errorMessage, localDate } from '../../lib/daily-workflows'
import type { DiaryEntry } from '../../types'
import SoftIcon from '../SoftIcon'
import { EmptyState, fieldClass, Notice, Panel, primaryClass, secondaryClass, WorkflowHeader } from '../WorkflowUI'

const moods = [['😊', '开心'], ['😢', '难过'], ['😡', '生气'], ['😌', '平静'], ['🤩', '兴奋'], ['😴', '疲惫'], ['😰', '焦虑'], ['🥰', '幸福'], ['🤔', '思考'], ['😎', '自信']]
const PAGE_SIZE = 20

export default function DiaryPage() {
  const [entries, setEntries] = useState<DiaryEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [more, setMore] = useState(false)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<DiaryEntry | null>(null)
  const [showNew, setShowNew] = useState(false)
  const [busy, setBusy] = useState(false)
  const [deleting, setDeleting] = useState<number | null>(null)
  const [search, setSearch] = useState('')
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [mood, setMood] = useState('')
  const [entryDate, setEntryDate] = useState(localDate)
  const mutation = useRef(false)
  const request = useRef(0)
  const invalidateRequests = useCallback(() => { request.current++ }, [])
  const dirty = showNew && (title !== (editing?.title || '') || content !== (editing?.content || '') || mood !== (editing?.mood || '') || entryDate !== (editing?.entry_date || localDate()))

  const loadEntries = useCallback(async (offset = 0) => {
    const current = ++request.current
    setLoading(true); setError('')
    try {
      const { data, error: issue } = await supabase.from('diary_entries').select('*')
        .order('entry_date', { ascending: false }).order('id', { ascending: false }).range(offset, offset + PAGE_SIZE)
      if (issue) throw issue
      if (current !== request.current) return
      const rows = (data || []) as DiaryEntry[]
      setMore(rows.length > PAGE_SIZE)
      setEntries(previous => offset ? [...previous, ...rows.slice(0, PAGE_SIZE).filter(row => !previous.some(entry => entry.id === row.id))] : rows.slice(0, PAGE_SIZE))
    } catch (issue) { if (current === request.current) setError(`手记加载失败：${errorMessage(issue)}`) }
    finally { if (current === request.current) setLoading(false) }
  }, [])

  useEffect(() => {
    const refresh = () => { void loadEntries() }
    refresh(); window.addEventListener('lifeos:data-changed', refresh)
    return () => { invalidateRequests(); window.removeEventListener('lifeos:data-changed', refresh) }
  }, [loadEntries, invalidateRequests])
  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const resetForm = () => {
    setTitle(''); setContent(''); setMood(''); setEntryDate(localDate()); setEditing(null); setShowNew(false)
  }
  const closeForm = () => {
    if (!dirty || window.confirm('这篇手记还有未保存的内容，确定放弃吗？')) resetForm()
  }
  const saveEntry = async () => {
    if (mutation.current || !content.trim() || !entryDate) return
    mutation.current = true; setBusy(true); setError('')
    try {
      const values = { title: title.trim(), content: content.trim(), mood, entry_date: entryDate, updated_at: new Date().toISOString() }
      const result = editing
        ? await supabase.from('diary_entries').update(values).eq('id', editing.id).select('id').single()
        : await supabase.from('diary_entries').insert(values).select('id').single()
      if (result.error) throw result.error
      resetForm(); await loadEntries()
    } catch (issue) { setError(`没有保存成功，内容仍保留在这里：${errorMessage(issue)}`) }
    finally { mutation.current = false; setBusy(false) }
  }
  const deleteEntry = async (id: number) => {
    if (mutation.current) return
    mutation.current = true; setBusy(true); setError('')
    try {
      const { error: issue } = await supabase.from('diary_entries').delete().eq('id', id).select('id').single()
      if (issue) throw issue
      setEntries(previous => previous.filter(entry => entry.id !== id)); setDeleting(null)
      if (editing?.id === id) resetForm()
    } catch (issue) { setError(`删除失败：${errorMessage(issue)}`) }
    finally { mutation.current = false; setBusy(false) }
  }
  const startEdit = (entry: DiaryEntry) => {
    if (dirty && !window.confirm('当前手记尚未保存，确定切换吗？')) return
    setEditing(entry); setTitle(entry.title || ''); setContent(entry.content || ''); setMood(entry.mood || ''); setEntryDate(entry.entry_date); setShowNew(true)
  }
  const visible = entries.filter(entry => `${entry.title} ${entry.content} ${entry.entry_date}`.toLowerCase().includes(search.trim().toLowerCase()))

  return <div className="page-enter flex h-full min-h-0 flex-col">
    <WorkflowHeader eyebrow="LITTLE MOMENTS" title="生活手记" description="把值得记住的瞬间，轻轻收在这里。" action={<button className={primaryClass} disabled={busy} onClick={() => showNew ? closeForm() : setShowNew(true)}>{showNew ? '收起编辑' : '+ 写一篇手记'}</button>} />
    <div className="min-h-0 flex-1 overflow-y-auto"><div className="mx-auto max-w-3xl space-y-6 px-4 pb-10 md:px-8">
      {error && <Notice retry={() => void loadEntries()}>{error}</Notice>}
      {showNew && <Panel><form onSubmit={event => { event.preventDefault(); void saveEntry() }}><fieldset disabled={busy} className="space-y-4">
        <div className="flex items-center justify-between gap-2"><h2 className="font-medium">{editing ? '编辑手记' : '今天，想记住什么？'}</h2>{dirty && <span className="text-xs text-app-textMuted">尚未保存</span>}</div>
        <label className="block space-y-2 text-xs text-app-textDim"><span>标题 · 可选</span><input autoFocus maxLength={160} value={title} onChange={event => setTitle(event.target.value)} placeholder="给今天起一个名字" className={fieldClass} /></label>
        <label className="block space-y-2 text-xs text-app-textDim"><span>正文</span><textarea aria-label="正文" required maxLength={50000} value={content} onChange={event => setContent(event.target.value)} placeholder="不必写得完整，从此刻的心情开始也很好……" rows={7} className={`${fieldClass} resize-y leading-loose`} /></label>
        <label className="block space-y-2 text-xs text-app-textDim"><span>记录日期</span><input required type="date" value={entryDate} onChange={event => setEntryDate(event.target.value)} className={fieldClass} /></label>
        <div><p className="mb-2 text-xs text-app-textDim">此刻的心情 · 可选</p><div className="flex flex-wrap gap-1.5">{moods.map(([emoji, label]) => <button type="button" key={emoji} aria-label={label} title={label} aria-pressed={mood === emoji} onClick={() => setMood(mood === emoji ? '' : emoji)} className={`grid h-10 w-10 place-items-center rounded-xl text-xl ${mood === emoji ? 'bg-app-surfaceAlt ring-2 ring-app-accent/60' : 'hover:bg-app-bg'}`}>{emoji}</button>)}</div></div>
        <div className="flex justify-end gap-2"><button type="button" onClick={closeForm} className={secondaryClass}>取消</button><button type="submit" disabled={!content.trim() || busy} className={primaryClass}>{busy ? '保存中…' : '保存手记'}</button></div>
      </fieldset></form></Panel>}
      {entries.length > 0 && <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-xs text-app-textDim">已加载 {entries.length} 篇手记</p><input aria-label="搜索已加载的手记" value={search} onChange={event => setSearch(event.target.value)} placeholder="搜索已加载的手记" className={`${fieldClass} max-w-xs`} /></div>}
      {visible.map(entry => <Panel key={entry.id}><article>
        <div className="mb-4 flex items-start justify-between gap-3"><div className="min-w-0"><p className="text-xs text-app-textMuted">{entry.entry_date}</p><h2 className="mt-2 break-words text-base font-medium">{entry.title || '无题手记'} <span>{entry.mood}</span></h2></div><div className="flex shrink-0 gap-1"><button disabled={busy} onClick={() => startEdit(entry)} aria-label={`编辑 ${entry.title || '手记'}`} className="rounded-lg px-2 py-2 text-xs text-app-textDim hover:bg-app-surfaceAlt">编辑</button><button disabled={busy} onClick={() => setDeleting(entry.id)} aria-label={`删除 ${entry.title || '手记'}`} className="rounded-lg px-2 py-2 text-xs text-app-textDim hover:bg-app-surfaceAlt">删除</button></div></div>
        <p className="whitespace-pre-wrap break-words text-sm leading-loose text-app-textDim">{entry.content}</p>
        {deleting === entry.id && <div role="alert" className="mt-4 rounded-2xl bg-app-bg p-4 text-sm"><p>删除这篇手记？此操作无法撤销。</p><div className="mt-3 flex gap-2"><button disabled={busy} className={secondaryClass} onClick={() => setDeleting(null)}>保留</button><button disabled={busy} className={primaryClass} onClick={() => void deleteEntry(entry.id)}>确认删除</button></div></div>}
      </article></Panel>)}
      {loading && <p role="status" className="py-8 text-center text-sm text-app-textDim">正在翻开手记…</p>}
      {!loading && !visible.length && <EmptyState symbol={<SoftIcon name="diary" />} title={search ? '还没有找到这段回忆' : '每一天，都有值得留下的片刻'}>{search ? '试试其他关键词，或加载更多手记。' : '开心的、平淡的，或者说不清的，都可以从第一篇手记开始。'}</EmptyState>}
      {more && <div className="text-center"><button disabled={loading || busy} onClick={() => void loadEntries(entries.length)} className={secondaryClass}>加载更早的手记</button></div>}
    </div></div>
  </div>
}

