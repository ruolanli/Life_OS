import { useState, useEffect, useRef, useCallback } from 'react'
import { useChat, type ReviewBoard } from '../../hooks/useChat'
import { personalities } from '../../lib/personalities'
import MessageList from './MessageList'
import ChatInput from './ChatInput'
import SoftIcon from '../SoftIcon'
import type { NavPage, Personality } from '../../types'
import { openBoards, type BoardDraft } from '../../lib/boards'
import BoardReview from '../Boards/BoardReview'
import { desktop } from '../../lib/desktop'
import type { ChatAttachment } from '../../lib/companion'

const starters: { icon: NavPage; title: string; detail: string; prompt: string }[] = [
  { icon: 'projects', title: '给今天一点方向', detail: '把想做的事，拆成小小的一步', prompt: '帮我规划今天，先问问我有什么事情要做，再一起确定最重要的一件事。' },
  { icon: 'diary', title: '听听自己的心情', detail: '开心或疲惫，都可以放在这里', prompt: '我想整理一下最近的状态，陪我聊聊吧，一次问我一个问题。' },
  { icon: 'pomodoro', title: '找回专注的感觉', detail: '从不被打扰的 25 分钟开始', prompt: '我有点难以进入专注状态，帮我找到一个简单的开始。' },
]

function CloudFriend() {
  return <div className="cloud-scene" aria-hidden="true"><span className="cloud-star star-one">✧</span><span className="cloud-star star-two">✦</span><svg viewBox="0 0 180 120" className="cloud-friend"><path d="M43 94C8 94 10 53 37 49c-2-32 43-43 57-19 24-18 49-1 48 22 32-1 37 42 3 42Z" fill="#fffefa" stroke="#e9d9cf" strokeWidth="1.4"/><ellipse cx="64" cy="72" rx="10" ry="5" fill="#f7c9cf"/><ellipse cx="117" cy="72" rx="10" ry="5" fill="#f7c9cf"/><path d="M73 62v5m35-5v5m-25 6q7 8 14 0" fill="none" stroke="#775d5c" strokeWidth="3" strokeLinecap="round"/><path d="m93 26 4-9 5 8" fill="#d3dfbc" stroke="#a9ba8d" strokeWidth="1.3"/></svg><span className="cloud-shadow" /></div>
}

export default function ChatPage({ userAvatar }: { userAvatar: string }) {
  const [review, setReview] = useState<{ draft: BoardDraft; finish: (id: number | null) => void } | null>(null)
  const [savedBoard, setSavedBoard] = useState<{ id: number; title: string } | null>(null)
  const [prefill, setPrefill] = useState<string>()
  const reviewBoard = useCallback<ReviewBoard>((draft, signal) => new Promise(resolve => {
    const abort = () => finish(null)
    function finish(id: number | null) {
      signal.removeEventListener('abort', abort)
      setReview(null)
      if (id !== null) setSavedBoard({ id, title: draft.title })
      resolve(id)
    }
    if (signal.aborted) { resolve(null); return }
    signal.addEventListener('abort', abort, { once: true })
    setReview({ draft, finish })
  }), [])
  const { messages, sending, loading, error, sessions, activeSessionId, sendMessage, deleteMessage,
    editAndResend, resend, loadSessions, createSession, switchSession, deleteSession, renameSession, stop, clearError } = useChat(reviewBoard)
  const [showNewDialog, setShowNewDialog] = useState(false)
  const [newPersonality, setNewPersonality] = useState<Personality>('default')
  const [creating, setCreating] = useState(false)
  const [rename, setRename] = useState<{ id: number; title: string } | null>(null)
  const [renaming, setRenaming] = useState(false)
  const starting = useRef(false)
  const modalRef = useRef<HTMLElement>(null)
  const openerRef = useRef<HTMLButtonElement>(null)
  useEffect(() => { void loadSessions() }, [loadSessions])
  useEffect(() => {
    const consumePrompt = () => {
      const hash = window.location.hash
      if (!hash.startsWith('#/chat?')) return
      const prompt = new URLSearchParams(hash.slice(7)).get('compose')
      if (!prompt) return
      setPrefill(prompt)
      window.history.replaceState(window.history.state, '', '#/chat')
    }
    consumePrompt()
    window.addEventListener('hashchange', consumePrompt)
    return () => window.removeEventListener('hashchange', consumePrompt)
  }, [])
  useEffect(() => {
    if (!showNewDialog) return
    const opener = openerRef.current
    modalRef.current?.querySelector<HTMLButtonElement>('button')?.focus()
    return () => opener?.focus()
  }, [showNewDialog])
  const activeSession = sessions.find((session) => session.id === activeSessionId)
  const activePersonality = activeSession?.personality || 'default'
  const busy = sending || creating || loading

  const handleCreate = async () => {
    if (starting.current) return
    starting.current = true; setCreating(true); clearError()
    try {
      if (await createSession(newPersonality)) setShowNewDialog(false)
    } finally { starting.current = false; setCreating(false) }
  }
  const handleSend = async (content: string, files?: ChatAttachment[]): Promise<boolean> => {
    if (busy || starting.current) return false
    clearError()
    if (!activeSessionId) {
      starting.current = true; setCreating(true)
      try {
        if (!await createSession('default')) return false
      } finally { starting.current = false; setCreating(false) }
    }
    setPrefill(undefined)
    return sendMessage(content, files)
  }
  const handleModalKey = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape' && !creating) setShowNewDialog(false)
    if (event.key !== 'Tab') return
    const buttons = modalRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')
    if (!buttons?.length) return
    const first = buttons[0], last = buttons[buttons.length - 1]
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
    if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
  }

  return <div className="chat-workspace page-enter">
    <header className="chat-topbar">
      <div><span className="section-dot" />陪我聊聊<span className="topbar-divider">/</span><span className="topbar-caption">给思绪一个温柔的落脚点</span></div>
      <div className="chat-topbar-actions">
        {sessions.length > 0 && <select aria-label="选择历史对话" value={activeSessionId || ''} onChange={(event) => void switchSession(Number(event.target.value))} disabled={busy} className="session-select">
          {!activeSessionId && <option value="" disabled>选择对话</option>}
          {sessions.map((session) => <option key={session.id} value={session.id}>{session.title}</option>)}
        </select>}
        <button ref={openerRef} className="new-chat-button" onClick={() => { clearError(); setShowNewDialog(true) }} disabled={busy}><span>＋</span>新对话</button>
      </div>
    </header>
    {savedBoard && <div className="board-saved-notice" role="status"><span>已保存「{savedBoard.title}」</span><button className="board-pill is-quiet" onClick={() => { openBoards(savedBoard.id); setSavedBoard(null) }}>打开版面</button><button type="button" aria-label="关闭版面保存提示" onClick={() => setSavedBoard(null)}>×</button></div>}
    {error && <div className="chat-error flex flex-wrap items-center justify-between gap-2" role="alert"><span>{error}</span><span className="flex gap-3"><button disabled={busy} onClick={() => void loadSessions()}>重新加载</button><button aria-label="关闭错误提示" onClick={clearError}>×</button></span></div>}
    {loading ? <div className="flex flex-1 items-center justify-center text-sm text-app-textDim" role="status">正在整理对话…</div> : messages.length === 0 ? <div className="welcome-scroll"><div className="welcome-content">
      <div className="welcome-intro"><span className="welcome-eyebrow">YOUR LITTLE CORNER OF CALM</span><CloudFriend /><h1>嗨，今天过得怎么样<span>？</span></h1><p>生活里的大事小事，我们都可以慢慢聊。<br className="mobile-break"/>从一个念头开始，让今天轻盈一点。</p></div>
      <ChatInput onSend={handleSend} disabled={busy} prefill={prefill} centered />
      <div className="starter-heading"><span>不知道从哪里开始？</span><span className="starter-line" /></div>
      <div className="starter-grid">{starters.map((item) => <button key={item.title} className={`starter-card starter-${item.icon}`} onClick={() => void handleSend(item.prompt)} disabled={busy}><span className="starter-icon"><SoftIcon name={item.icon}/></span><strong>{item.title}</strong><span className="starter-description">{item.detail}</span><span className="starter-arrow">↗</span></button>)}</div>
      <p className="welcome-footnote">✧ &nbsp; 不必着急，成长有自己的时区。</p>
    </div></div> : <>
      <div className="conversation-caption flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0"><span className="block truncate">{activeSession?.title}</span><span className="text-xs text-app-textMuted">{activeSession?.persona_name || personalities[activePersonality].name}{messages.length >= 200 ? ' · 显示最近 200 条消息' : ''}</span></div>
        <div className="flex shrink-0 gap-3 text-xs text-app-textDim">
          {sending ? <button onClick={stop}>停止生成</button> : <><button disabled={busy} onClick={() => activeSession && setRename({ id: activeSession.id, title: activeSession.title })}>重命名</button><button disabled={busy} onClick={() => activeSessionId && void deleteSession(activeSessionId)}>删除对话</button></>}
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col"><MessageList messages={messages} sending={sending} onDelete={deleteMessage} onEdit={editAndResend} onResend={resend} userAvatar={userAvatar} botAvatar={personalities[activePersonality].chatAvatar}/></div>
      <ChatInput onSend={handleSend} disabled={busy} prefill={prefill}/>
    </>}
    {review && <BoardReview draft={review.draft} finish={review.finish} />}
    {rename && <div className="chat-modal-overlay">
      <section className="chat-modal" role="dialog" aria-modal="true" aria-labelledby="rename-heading" onKeyDown={event => { if (event.key === 'Escape' && !renaming) setRename(null) }}>
        <h2 id="rename-heading">重命名对话</h2>
        <form className="auth-form" onSubmit={async event => {
          event.preventDefault()
          if (renaming || !rename.title.trim()) return
          setRenaming(true)
          try { if (await renameSession(rename.id, rename.title)) setRename(null) }
          finally { setRenaming(false) }
        }}>
          <label>对话名称<input autoFocus value={rename.title} maxLength={80} required disabled={renaming} onChange={event => setRename({ ...rename, title: event.target.value })} /></label>
          {error && <p role="alert" className="form-error">{error}</p>}
          <div className="flex gap-3"><button className="primary-button" disabled={renaming || !rename.title.trim()}>保存</button><button type="button" className="text-button" disabled={renaming} onClick={() => setRename(null)}>取消</button></div>
        </form>
      </section>
    </div>}
    {showNewDialog && <div className="chat-modal-overlay" onClick={() => !creating && setShowNewDialog(false)}>
      <section ref={modalRef} role="dialog" aria-modal="true" aria-labelledby="new-chat-heading" className="chat-modal" onClick={(event) => event.stopPropagation()} onKeyDown={handleModalKey}>
        <div className="flex items-center justify-between"><span className="welcome-eyebrow">A FRESH LITTLE START</span><button aria-label="关闭" disabled={creating} onClick={() => setShowNewDialog(false)}>×</button></div>
        <h2 id="new-chat-heading">想要怎样的陪伴？</h2><p>选择此刻喜欢的语气，开始一段新对话。</p>
        <div className="personality-options">{(Object.entries(personalities) as [Personality, typeof personalities.default][]).filter(([key]) => !desktop || key === 'default').map(([key, value]) => <button key={key} disabled={creating} aria-pressed={newPersonality === key} onClick={() => setNewPersonality(key)} className={newPersonality === key ? 'selected' : ''}><span>{value.icon}</span><span><strong>{value.name}</strong><small>{desktop ? '新对话会使用你在 AI 家园里启用的性格。' : value.description}</small></span><span>{newPersonality === key ? '✓' : ''}</span></button>)}</div>
        {error && <p role="alert" className="text-red-600">{error}</p>}
        <button className="begin-chat" onClick={() => void handleCreate()} disabled={creating}>{creating ? '正在准备…' : '开始新对话'}<span>↗</span></button>
      </section>
    </div>}
  </div>
}
