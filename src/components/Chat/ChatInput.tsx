import { useState, useRef, useEffect } from 'react'
import { desktop } from '../../lib/desktop'
import { chatAttachmentAccept, prepareChatAttachment } from '../../lib/chat-attachments'
import type { ChatAttachment } from '../../lib/companion'

function SendIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-[17px] w-[17px]">
      <path
        d="M4.72 11.3 18.82 5.67c.88-.35 1.74.51 1.38 1.39l-5.63 14.08c-.34.86-1.57.83-1.87-.04l-1.86-5.46a1.1 1.1 0 0 0-.68-.68L4.76 13.1c-.89-.3-.92-1.54-.04-1.8Z"
        fill="currentColor"
      />
      <path
        d="M10.58 14.06 19.7 6.49"
        fill="none"
        stroke="white"
        strokeWidth="1.45"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.94"
      />
    </svg>
  )
}

function SpinnerIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-[17px] w-[17px] animate-spin">
      <circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" strokeOpacity="0.22" strokeWidth="2.2" />
      <path d="M12 4a8 8 0 0 1 8 8" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  )
}

interface Props {
  onSend: (content: string, files?: ChatAttachment[]) => Promise<boolean>
  disabled: boolean
  centered?: boolean
  prefill?: string
}

export default function ChatInput({ onSend, disabled, centered = false, prefill }: Props) {
  const [input, setInput] = useState(prefill ?? '')
  const [files, setFiles] = useState<ChatAttachment[]>([])
  const [preparing, setPreparing] = useState(false)
  const [fileError, setFileError] = useState('')
  const ref = useRef<HTMLTextAreaElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const submitting = useRef(false)
  const preparingRef = useRef(false)
  useEffect(() => { if (prefill) setInput(prefill) }, [prefill])

  useEffect(() => {
    if (!disabled && window.matchMedia('(min-width: 768px)').matches) ref.current?.focus()
  }, [disabled])

  useEffect(() => {
    if (!ref.current) return
    const element = ref.current
    const minHeight = 30

    element.style.height = `${minHeight}px`
    const nextHeight = Math.max(minHeight, Math.min(element.scrollHeight, 168))
    element.style.height = `${nextHeight}px`
  }, [input])

  const handleSend = async () => {
    if ((!input.trim() && !files.length) || disabled || submitting.current || preparingRef.current) return
    submitting.current = true
    try {
      if (await onSend(input.trim() || '请查看我发送的附件。', files.length ? files : undefined)) { setInput(''); setFiles([]); setFileError('') }
    } finally { submitting.current = false }
  }

  async function addFiles(selected: File[]) {
    if (!desktop || disabled || !selected.length || preparingRef.current || submitting.current) return
    if (files.length + selected.length > 2) { setFileError('每条消息最多添加 2 个附件。'); return }
    preparingRef.current = true; setPreparing(true); setFileError('')
    try {
      const prepared = await Promise.all(selected.map(prepareChatAttachment))
      setFiles(current => [...current, ...prepared])
    } catch (issue) { setFileError(issue instanceof Error ? issue.message : '无法读取附件。') }
    finally { preparingRef.current = false; setPreparing(false) }
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.nativeEvent.keyCode !== 229) {
      e.preventDefault()
      void handleSend()
    }
  }

  return (
    <div className={centered ? 'composer-container' : 'composer-container composer-bottom'}>
      <div className="composer-shell">
        <div className="composer-card" onDragOver={event => { if (desktop && event.dataTransfer.types.includes('Files')) event.preventDefault() }}
          onDrop={event => { if (desktop && event.dataTransfer.files.length) { event.preventDefault(); void addFiles(Array.from(event.dataTransfer.files)) } }}>
          {files.length > 0 && <div className="chat-file-strip" aria-label="待发送附件">{files.map((file, index) => <div className="chat-file" key={index}>
            {file.kind === 'image' && <img src={file.data} alt="" />}<span>{file.name}</span><button type="button" aria-label={`移除 ${file.name}`} disabled={disabled || preparing} onClick={() => setFiles(current => current.filter((_, i) => i !== index))}>×</button>
          </div>)}<p>附件内容将随消息发送给当前模型。</p></div>}
          {fileError && <p className="form-error" role="alert">{fileError}</p>}
          {preparing && <p className="chat-file-feedback" role="status">正在读取附件…</p>}
          <div className="composer-entry">
            <div className="min-w-0">
              <textarea
                ref={ref}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                onPaste={event => { if (desktop && event.clipboardData.files.length) { event.preventDefault(); void addFiles(Array.from(event.clipboardData.files)) } }}
                rows={1}
                className="block h-[30px] min-h-[30px] max-h-[168px] w-full resize-none overflow-y-auto bg-transparent p-0 text-[15px] leading-[30px] text-app-text outline-none placeholder:text-app-textMuted"
                aria-label="发送给 Life OS 的消息"
                maxLength={20000}
                placeholder="把此刻的想法，轻轻放在这里…"
                disabled={disabled}
              />
            </div>
            <div className="flex items-center justify-center">
              {desktop && <>
                <input ref={picker} type="file" multiple accept={chatAttachmentAccept} hidden onChange={event => { void addFiles(Array.from(event.target.files ?? [])); event.target.value = '' }} />
                <button type="button" className="chat-attach-button" title="添加图片或文件" aria-label="添加图片或文件" disabled={disabled || preparing} onClick={() => picker.current?.click()}>+</button>
              </>}
              <button
                onClick={handleSend}
                disabled={disabled || preparing || (!input.trim() && !files.length)}
                aria-label={disabled ? '发送中' : '发送消息'}
                className="composer-send"
              >
                {disabled ? <SpinnerIcon /> : <SendIcon />}
              </button>
            </div>
          </div>
          <div className="composer-footer"><span>✧ &nbsp; 你的日常，我都认真听</span><span>Enter 发送 · Shift + Enter 换行</span></div>
        </div>
      </div>
    </div>
  )
}
