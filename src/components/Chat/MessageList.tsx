import { useEffect, useMemo, useRef, useState } from 'react'
import ChatMarkdown from './ChatMarkdown'
import type { Message } from '../../types'
import { GiftEnvelope, MoodFace } from './ChatExpression'
import { splitChatMessages } from '../../lib/chat-markdown'

interface Props {
  messages: Message[]
  sending: boolean
  userAvatar: string
  botAvatar: string
  onDelete: (id: number) => void
  onEdit: (id: number, newContent: string) => Promise<boolean>
  onResend: (id: number) => void
}

function Avatar({ src, emoji, isUser }: { src?: string; emoji?: string; isUser: boolean }) {
  if (src) {
    return (
      <img
        src={src}
        alt={isUser ? '我的头像' : '助手头像'}
        className="h-9 w-9 shrink-0 rounded-2xl border border-app-border/70 object-cover bg-app-surface shadow-sm"
      />
    )
  }
  return (
    <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl border text-sm shadow-sm ${
      isUser ? 'border-app-border/70 bg-app-surfaceAlt text-app-text' : 'border-app-border/70 bg-app-surface text-app-text'
    }`}>
      <span>{isUser ? '👤' : emoji}</span>
    </div>
  )
}

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
}

function Bubble({
  msg, isFirst, userAvatar, botAvatar, sending,
  onDelete, onEdit, onResend,
}: {
  msg: Message; isFirst: boolean; userAvatar: string; botAvatar: string; sending: boolean
  onDelete: (id: number) => void; onEdit: (id: number, newContent: string) => Promise<boolean>; onResend: (id: number) => void
}) {
  const [editing, setEditing] = useState(false)
  const [editText, setEditText] = useState(msg.content)
  const isUser = msg.role === 'user'
  const parts = useMemo(() => isUser ? [] : splitChatMessages(msg.content), [isUser, msg.content])
  const stagger = msg.animateParts && parts.length > 1 ? Math.min(240, 1600 / (parts.length - 1)) : 0

  const handleSaveEdit = async () => {
    if (!editText.trim() || sending) return
    if (editText.trim() === msg.content || await onEdit(msg.id, editText.trim())) setEditing(false)
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.nativeEvent.keyCode !== 229) { e.preventDefault(); void handleSaveEdit() }
    if (e.key === 'Escape') { setEditText(msg.content); setEditing(false) }
  }

  return (
    <div
      className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
      data-message-role={msg.role}
    >
      {!isUser && (isFirst || msg.metadata?.mood) && (
        <div className="mt-1 shrink-0">
          {msg.metadata?.mood ? <MoodFace mood={msg.metadata.mood} /> : <Avatar emoji={botAvatar} isUser={false} />}
        </div>
      )}
      {!isUser && !isFirst && !msg.metadata?.mood && <div className="w-9 shrink-0" />}

      <div className={`flex min-w-0 max-w-[85%] flex-col gap-1.5 md:max-w-[78%] ${isUser ? 'items-end' : 'items-start'}`}>
        {isUser ? <div className="relative max-w-full break-words px-4 py-3.5 text-[15px] leading-7 rounded-[26px] rounded-br-[10px] bg-app-text text-white shadow-[0_12px_28px_rgba(31,36,48,0.10)]">
          {editing ? (
            <div className="w-full min-w-0 md:min-w-[220px]">
              <textarea aria-label="编辑消息" maxLength={20000} disabled={sending} value={editText} onChange={(e) => setEditText(e.target.value)} onKeyDown={handleKeyDown}
                className="w-full resize-none rounded-2xl border border-white/20 bg-white/10 px-3 py-2.5 text-sm text-white outline-none" rows={3} autoFocus />
              <div className="mt-3 flex justify-end gap-2">
                <button onClick={() => { setEditText(msg.content); setEditing(false) }}
                  className="rounded-xl px-2.5 py-1.5 text-xs text-white/70 hover:text-white">取消</button>
                <button onClick={() => void handleSaveEdit()} disabled={sending || !editText.trim()}
                  className="rounded-xl bg-white/18 px-3 py-1.5 text-xs text-white hover:bg-white/26">保存并重新发送</button>
              </div>
            </div>
          ) : <span className="whitespace-pre-wrap">{msg.content}</span>}
        </div> : parts.map((part, index) => <div key={index}
          className={`markdown-body relative max-w-full break-words px-4 py-3.5 text-[15px] leading-7 rounded-[26px] rounded-bl-[10px] border border-app-border/70 bg-app-surface text-app-text shadow-[0_6px_24px_rgba(31,36,48,0.04)]${stagger ? ' chat-message-reveal' : ''}`}
          style={stagger ? { animationDelay: `${index * stagger}ms` } : undefined}>
          <ChatMarkdown content={part} />
        </div>)}

        {msg.metadata?.attachments?.length ? <div className="chat-file-strip" aria-label="发送的附件">{msg.metadata.attachments.map((file, index) => <div className="chat-file" key={index}>
          {file.kind === 'image' && <img src={file.data} alt="" />}<span>{file.name}</span>
        </div>)}</div> : null}
        {msg.metadata?.gift && <GiftEnvelope gift={msg.metadata.gift} />}

        <div className={`flex flex-wrap items-center gap-2 px-1 ${isUser ? 'flex-row-reverse' : ''}`}>
          <span className="text-[10px] text-app-textMuted">{formatTime(msg.created_at)}</span>
          {!msg.dbId && <span className="text-xs text-amber-700">尚未保存</span>}
          {!editing && (
            <div className="flex items-center gap-1.5">
              {isUser && (
                <button disabled={sending} onClick={() => { setEditText(msg.content); setEditing(true) }}
                  className="rounded-full border border-app-border/70 bg-app-surface px-2.5 py-1 text-[11px] text-app-textMuted transition hover:text-app-text" title="编辑">编辑</button>
              )}
              <button disabled={sending} onClick={() => onResend(msg.id)}
                className="rounded-full border border-app-border/70 bg-app-surface px-2.5 py-1 text-[11px] text-app-textMuted transition hover:text-app-text" title="重新生成">重试</button>
              <button disabled={sending} onClick={() => onDelete(msg.id)}
                className="rounded-full border border-app-border/70 bg-app-surface px-2.5 py-1 text-[11px] text-app-textMuted transition hover:text-red-500" title="删除">删除</button>
            </div>
          )}
        </div>
      </div>

      {isUser && isFirst && (
        <div className="mt-1 shrink-0">
          <Avatar src={userAvatar || undefined} isUser={true} />
        </div>
      )}
      {isUser && !isFirst && <div className="w-9 shrink-0" />}
    </div>
  )
}

export default function MessageList({ messages, sending, userAvatar, botAvatar, onDelete, onEdit, onResend }: Props) {
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'nearest' })
  }, [messages])

  if (messages.length === 0) {
    return null
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-3 py-6 md:px-8 md:py-8" aria-label="对话记录">
      <div className="mx-auto flex max-w-4xl flex-col gap-7">
        {messages.map((msg, index) => {
          const previousRole = messages[index - 1]?.role
          const isFirst = msg.role !== previousRole
          return (
            <Bubble key={msg.id} msg={msg} isFirst={isFirst} userAvatar={userAvatar} botAvatar={botAvatar} sending={sending}
              onDelete={onDelete} onEdit={onEdit} onResend={onResend} />
          )
        })}
        {sending && (
          <div className="flex justify-start gap-3" role="status" aria-label="正在回复">
            <div className="mt-1 shrink-0">
              <Avatar emoji={botAvatar} isUser={false} />
            </div>
            <div className="rounded-[24px] rounded-bl-[10px] border border-app-border/70 bg-app-surface px-4 py-3 text-sm text-app-textDim shadow-[0_6px_24px_rgba(31,36,48,0.04)]">
              <span className="inline-flex gap-1.5">
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-app-textMuted" style={{ animationDelay: '0ms' }} />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-app-textMuted" style={{ animationDelay: '150ms' }} />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-app-textMuted" style={{ animationDelay: '300ms' }} />
              </span>
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>
    </div>
  )
}
