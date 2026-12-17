export type Mood = 'calm' | 'happy' | 'sad' | 'angry'
export type GiftKind = 'ring' | 'flower' | 'star'
export interface ReplyDecoration { mood?: Mood; gift?: { kind: GiftKind; note: string } }
export interface ChatAttachment { kind: 'image' | 'text'; name: string; data: string }
export interface MessageMetadata extends ReplyDecoration { attachments?: ChatAttachment[] }

export type CompanionKind = 'persona' | 'diary' | 'post' | 'song'
export interface CompanionInput {
  id?: number; kind: CompanionKind; title: string; body: string; artist?: string; url?: string; author: 'user' | 'assistant'
}
export interface CompanionItem extends CompanionInput { id: number; active: number; artist: string; url: string; created_at: string }

export const moods = ['calm', 'happy', 'sad', 'angry'] as const
export const giftKinds = ['ring', 'flower', 'star'] as const
export const giftLabels = { ring: '戒指', flower: '一枝花', star: '一颗星星' }
export const companionTools = [
  { type: 'function', function: { name: 'express_reply', description: '为当前回复选一个表情，也可以在合适的时候送小礼物。用户提出礼物请求时可选戒指、花或星星。礼物会以可拆开的信封显示。每条回复最多一次。', parameters: {
    type: 'object', properties: { mood: { type: 'string', enum: moods }, gift: { type: 'string', enum: giftKinds }, note: { type: 'string', description: '可选的简短寄语' } },
  } } },
  { type: 'function', function: { name: 'write_ai_home', description: '用户请你写家园日记或动态时，生成一条本机家园记录，经用户确认后保存。', parameters: {
    type: 'object', properties: { kind: { type: 'string', enum: ['diary', 'post'] }, title: { type: 'string' }, body: { type: 'string' } }, required: ['kind', 'title', 'body'],
  } } },
  { type: 'function', function: { name: 'add_shared_song', description: '用户要求加入共同歌单或邀请你选歌时，提出一首歌曲，经确认后加入。只有知道正确链接时才填写链接。', parameters: {
    type: 'object', properties: { title: { type: 'string' }, artist: { type: 'string' }, url: { type: 'string' }, body: { type: 'string', description: '推荐寄语' } }, required: ['title'],
  } } },
] as const

export function replyDecoration(input: Record<string, unknown>): ReplyDecoration {
  const mood = moods.find(value => value === input.mood)
  const kind = giftKinds.find(value => value === input.gift)
  return { ...(mood ? { mood } : {}), ...(kind ? { gift: { kind, note: typeof input.note === 'string' ? input.note.slice(0, 280) : '' } } : {}) }
}

export function readMessageMetadata(input: unknown): MessageMetadata | undefined {
  if (typeof input !== 'string' || input.length > 1_000_000) return
  try {
    const value = JSON.parse(input)
    if (!value || typeof value !== 'object') return
    const decoration = replyDecoration({ mood: value.mood, gift: value.gift?.kind, note: value.gift?.note })
    const attachments = Array.isArray(value.attachments) ? value.attachments.filter((file: Partial<ChatAttachment> | null) => file && typeof file.name === 'string' && typeof file.data === 'string' &&
      ((file.kind === 'image' && /^data:image\/jpeg;base64,[a-z0-9+/=]+$/i.test(file.data)) || file.kind === 'text')).slice(0, 2) as ChatAttachment[] : undefined
    return { ...decoration, attachments }
  } catch { return undefined }
}
