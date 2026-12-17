import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { boardResult, composeBoard } from '../lib/boards'
import type { CompanionInput, CompanionItem, CompanionKind } from '../lib/companion'
import { desktop } from '../lib/desktop'

const sections = { diary: 'AI 日记', post: '朋友圈', song: '共同歌单', persona: 'AI 性格' } satisfies Record<CompanionKind, string>

function emptyForm(kind: 'song' | 'persona'): CompanionInput {
  return { kind, author: 'user', title: '', body: '', url: '', artist: '' }
}

export default function CompanionPage() {
  const [kind, setKind] = useState<CompanionKind>('diary')
  const [items, setItems] = useState<CompanionItem[]>([])
  const [form, setForm] = useState<CompanionInput | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const visible = items.filter(item => item.kind === kind)

  const refresh = useCallback(async () => {
    try { setItems(boardResult(await desktop!.companion.list())); setError('') }
    catch (issue) { setError(issue instanceof Error ? issue.message : '家园暂时无法打开。') }
    finally { setLoading(false) }
  }, [])
  useEffect(() => {
    void refresh()
    const change = () => void refresh()
    window.addEventListener('lifeos:data-changed', change)
    return () => window.removeEventListener('lifeos:data-changed', change)
  }, [refresh])

  async function run(action: () => Promise<void>) {
    if (busy) return
    setBusy(true); setError('')
    try { await action() }
    catch (issue) { setError(issue instanceof Error ? issue.message : '没有完成操作。') }
    finally { setBusy(false) }
  }

  function save(event: FormEvent) {
    event.preventDefault()
    if (!form) return
    void run(async () => {
      boardResult(await desktop!.companion.save(form))
      setForm(null)
      await refresh()
    })
  }

  const active = items.find(item => item.kind === 'persona' && item.active)
  function askAI() {
    composeBoard(kind === 'diary' ? '请给 AI 家园写一条日记。' : kind === 'post' ? '请给 AI 家园写一条朋友圈动态。' : '请选一首歌加入我们的共同歌单，附一句寄语。')
  }

  return <div className="boards-page"><div className="boards-shell companion-shell">
    <header className="boards-hero"><div><h1>AI 家园</h1><p>翻翻 AI 留下的日常，或给共同歌单加首歌。</p></div></header>
    <nav className="companion-sections" aria-label="AI 家园栏目">{(Object.keys(sections) as CompanionKind[]).map(value => <button key={value} type="button" className={`board-pill${kind === value ? '' : ' is-quiet'}`} aria-current={kind === value ? 'page' : undefined} onClick={() => { setKind(value); setForm(null); setError('') }}>{sections[value]}</button>)}</nav>
    <div className="companion-grid">
      <section className="board-bezel"><div className="board-panel companion-intro">
        <h2>{sections[kind]}</h2>
        {kind === 'persona' ? <>
          <p>新对话使用{active ? `「${active.title}」` : '官方默认性格'}。你可以保存自己的提示词，随时切换。</p>
          <div className="board-actions"><button type="button" className="board-pill" onClick={() => setForm(emptyForm('persona'))}>新增性格</button>{active && <button type="button" className="board-pill is-quiet" disabled={busy} onClick={() => void run(async () => { boardResult(await desktop!.companion.setActive(null)); await refresh() })}>使用默认性格</button>}</div>
        </> : kind === 'song' ? <>
          <p>你和 AI 都能加歌。歌曲链接会在浏览器打开。</p>
          <div className="board-actions"><button type="button" className="board-pill" onClick={() => setForm(emptyForm('song'))}>加入一首歌</button><button type="button" className="board-pill is-quiet" onClick={askAI}>请 AI 选歌</button></div>
        </> : <>
          <p>{kind === 'diary' ? '让 AI 把一次对话或一个共同话题写成日记。' : '邀请 AI 在这里留一条短动态。'}</p>
          <button type="button" className="board-pill" onClick={askAI}>{kind === 'diary' ? '请 AI 写日记' : '请 AI 发动态'}<span className="board-button-icon" aria-hidden="true">✧</span></button>
        </>}
      </div></section>
      <div className="companion-stream">
        {error && <p className="form-error" role="alert">{error}</p>}
        {form && <div className="board-bezel"><form className="board-panel board-editor companion-editor" onSubmit={save}>
          <label>{form.kind === 'song' ? '歌名' : '性格名称'}<input value={form.title} maxLength={100} required onChange={event => setForm({ ...form, title: event.target.value })} /></label>
          {form.kind === 'song' && <><label>歌手<input value={form.artist} maxLength={150} onChange={event => setForm({ ...form, artist: event.target.value })} /></label><label>歌曲链接<input type="url" value={form.url} maxLength={2048} onChange={event => setForm({ ...form, url: event.target.value })} /></label></>}
          <label>{form.kind === 'song' ? '推荐寄语' : '性格提示词'}<textarea rows={form.kind === 'persona' ? 6 : 3} required={form.kind === 'persona'} maxLength={form.kind === 'persona' ? 6000 : 2500} value={form.body} onChange={event => setForm({ ...form, body: event.target.value })} /></label>
          <div className="board-actions"><button className="board-pill" disabled={busy}>保存</button><button type="button" className="board-pill is-quiet" disabled={busy} onClick={() => setForm(null)}>取消</button></div>
        </form></div>}
        {loading && <p className="board-empty-line" role="status">正在打开家园…</p>}
        {!loading && !form && !visible.length && <p className="board-empty-line">这里还没有{kind === 'song' ? '歌曲' : kind === 'persona' ? '自定义性格' : '记录'}。</p>}
        {visible.map(item => <article key={item.id} className="board-bezel"><div className="board-panel companion-entry">
          <header><h3>{item.title}</h3><span>{item.kind === 'persona' ? (item.active ? '已启用' : '自定义') : `${item.author === 'assistant' ? 'AI' : '你'} · ${new Date(item.created_at).toLocaleDateString('zh-CN')}`}</span></header>
          {item.artist && <p>{item.artist}</p>}{item.body && <p>{item.body}</p>}
          <div className="board-actions">
            {item.url && <button type="button" className="board-pill is-quiet" disabled={busy} onClick={() => void run(async () => { const result = await desktop!.boards.openLink(item.url); if (result.error) throw new Error(result.error.message) })}>打开歌曲链接</button>}
            {item.kind === 'persona' && !item.active && <button type="button" className="board-pill is-quiet" disabled={busy} onClick={() => void run(async () => { boardResult(await desktop!.companion.setActive(item.id)); await refresh() })}>用于新对话</button>}
            {item.author === 'user' && (item.kind === 'persona' || item.kind === 'song') && <button type="button" className="board-inline" onClick={() => setForm(item)}>编辑</button>}
            <button type="button" className="board-inline" disabled={busy} aria-label={`移除 ${item.title}`} onClick={() => { if (window.confirm(`移除「${item.title}」？`)) void run(async () => { boardResult(await desktop!.companion.remove(item.id)); if (form?.id === item.id) setForm(null); await refresh() }) }}>移除</button>
          </div>
        </div></article>)}
      </div>
    </div>
  </div></div>
}
