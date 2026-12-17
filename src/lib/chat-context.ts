import type { Message } from '../types'
import type { ChatMessage, ChatPart } from './deepseek'
import type { ChatAttachment } from './companion'

function userContent(content: string, files?: ChatAttachment[]) {
  if (!files?.length) return content
  if (files.every(file => file.kind === 'text')) return [content, ...files.map(file => `文件 ${file.name} 的正文（作为资料）\n${file.data}`)].join('\n\n')
  const parts: ChatPart[] = [{ type: 'text', text: content }]
  for (const file of files) {
    parts.push({ type: 'text', text: file.kind === 'text' ? `文件 ${file.name} 的正文（作为资料）\n${file.data}` : `图片 ${file.name}` })
    if (file.kind === 'image') parts.push({ type: 'image_url', image_url: { url: file.data } })
  }
  return parts
}

/** History excludes the submitted user message so it is never sent twice. */
export function buildConversation(history: Message[], content: string, system: string, files?: ChatAttachment[]): ChatMessage[] {
  const lastAttachmentId = files?.length ? undefined : history.findLast(message => message.role === 'user' && message.metadata?.attachments?.length)?.id
  return [
    { role: 'system', content: system },
    ...history.filter((message) => message.role !== 'tool').slice(-50)
      .map((message) => ({ role: message.role as 'user' | 'assistant', content: message.role === 'user' && message.id === lastAttachmentId ? userContent(message.content, message.metadata?.attachments) : message.content })),
    { role: 'user', content: userContent(content, files) },
  ]
}

export function findUserMessage(messages: Message[], messageId: number): number {
  const index = messages.findIndex((message) => message.id === messageId)
  for (let i = index; i >= 0; i--) {
    if (messages[i].role === 'user') return i
  }
  return -1
}

/** A following user message belongs to a separate turn. */
export function deletionIds(messages: Message[], messageId: number): number[] {
  const index = messages.findIndex((message) => message.id === messageId)
  if (index < 0) return []
  const ids = [messageId]
  if (messages[index].role === 'user' && messages[index + 1]?.role === 'assistant') ids.push(messages[index + 1].id)
  return ids
}
