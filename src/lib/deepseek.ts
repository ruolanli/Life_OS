import { supabase } from './supabase'
import { tools } from './tools'
import { desktop } from './desktop'
import { boardTools } from './boards'
import { companionTools } from './companion'

export type ChatPart = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: string | ChatPart[] | null
  tool_calls?: ToolCall[]
  tool_call_id?: string
}
export interface ToolCall {
  id: string
  type: 'function'
  function: { name: string; arguments: string }
}
export interface ChatResponse {
  content: string
  assistantMessage: { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
}

export async function chat(messages: ChatMessage[], signal?: AbortSignal): Promise<ChatResponse> {
  if (desktop) {
    const bridge = desktop
    signal?.throwIfAborted()
    const id = crypto.randomUUID()
    const stop = () => bridge.stopChat(id)
    signal?.addEventListener('abort', stop, { once: true })
    try {
      const { data, error } = await bridge.chat(id, { messages, tools: [...tools, ...boardTools, ...companionTools] })
      signal?.throwIfAborted()
      if (error) throw new Error(error.message)
      return parseReply(data)
    } finally { signal?.removeEventListener('abort', stop) }
  }
  // Provider credentials belong in Edge Function secrets, never in the browser.
  const { data, error } = await supabase.functions.invoke('chat', {
    body: { messages, tools }, signal, timeout: 90_000,
  })
  if (signal?.aborted) throw new DOMException('已停止生成', 'AbortError')
  if (error) {
    const status = error.context instanceof Response ? error.context.status : 0
    if (status === 401 || status === 403) throw new Error('登录已过期或没有访问权限，请重新登录。')
    if (status === 429) throw new Error('请求有些频繁，请稍后再试。')
    if (status === 503) throw new Error('AI 服务尚未配置，请完成服务端配置后重试。')
    if (status === 404) throw new Error('AI 服务尚未部署，请先部署 chat 函数。')
    throw new Error('暂时无法获得回复，请检查网络或稍后重试。你的消息已保留。')
  }
  return parseReply(data)
}

function parseReply(data: unknown): ChatResponse {
  const message = (data as { choices?: { message?: ChatResponse['assistantMessage'] }[] } | null)?.choices?.[0]?.message
  if (!message || (typeof message.content !== 'string' && !Array.isArray(message.tool_calls))) {
    throw new Error('AI 返回了无效回复，请重试。')
  }
  if (message.tool_calls && (!Array.isArray(message.tool_calls) || message.tool_calls.some((call: ToolCall) =>
    !call?.id || typeof call.function?.name !== 'string' || typeof call.function?.arguments !== 'string'))) {
    throw new Error('AI 返回了无效操作，请重试。')
  }
  return { content: message.content || '', assistantMessage: { role: 'assistant', content: message.content || null, tool_calls: message.tool_calls } }
}
