import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
})

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  const authorization = request.headers.get('Authorization') || ''
  if (!authorization.startsWith('Bearer ')) return json({ error: '请先登录。' }, 401)
  const client = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authorization } }, auth: { persistSession: false },
  })
  try {
    const { data: { user }, error: authError } = await client.auth.getUser(authorization.slice(7))
    if (authError || !user) return json({ error: '登录已过期，请重新登录。' }, 401)
    const { data: owner, error: ownerError } = await client.rpc('is_workspace_owner')
    if (ownerError || owner !== true) return json({ error: '无权访问此空间。' }, 403)
    const key = Deno.env.get('DEEPSEEK_API_KEY')
    if (!key) return json({ error: 'AI 服务尚未配置，请设置服务端密钥。' }, 503)
    // Bound request size even when Content-Length is missing.
    const reader = request.body?.getReader()
    if (!reader) return json({ error: '请求为空。' }, 400)
    let size = 0
    const chunks: Uint8Array[] = []
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > 512_000) { await reader.cancel(); return json({ error: '对话过长，请新建对话。' }, 413) }
      chunks.push(value)
    }
    const bytes = new Uint8Array(size)
    let offset = 0
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length }
    let body
    try { body = JSON.parse(new TextDecoder().decode(bytes)) } catch { return json({ error: '无效的请求。' }, 400) }
    if (!Array.isArray(body?.messages) || !body.messages.length || body.messages.length > 100 ||
      body.messages.some((m: { role?: string; content?: unknown }) => !['system', 'user', 'assistant', 'tool'].includes(m?.role || '') || !(typeof m.content === 'string' || m.content === null))) {
      return json({ error: '无效的对话格式。' }, 400)
    }
    if (body.tools !== undefined && (!Array.isArray(body.tools) || body.tools.length > 64)) return json({ error: '无效的工具格式。' }, 400)
    const response = await fetch('https://api.deepseek.com/chat/completions', {
      method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'deepseek-flash',
        thinking: { type: 'disabled' },
        messages: body.messages,
        tools: body.tools,
        max_tokens: 4096,
      }),
      signal: AbortSignal.timeout(60_000),
    })
    if (!response.ok) return json({ error: response.status === 429 ? 'AI 服务繁忙，请稍后重试。' : 'AI 服务暂时不可用，请稍后重试。' }, response.status === 429 ? 429 : 502)
    return json(await response.json())
  } catch (error) {
    return json({ error: error instanceof DOMException && error.name === 'TimeoutError' ? '回复超时，请重试。' : '服务连接失败，请稍后重试。' }, 502)
  }
})
