import type { ChatAttachment } from './companion'

export const chatAttachmentAccept = 'image/png,image/jpeg,image/webp,.pdf,.docx,.txt,.md'
const maxFileBytes = 8 * 1024 * 1024
const maxText = 12_000

async function prepareImage(file: File) {
  const image = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    const ratio = Math.min(1, 1280 / Math.max(image.width, image.height))
    canvas.width = Math.max(1, Math.round(image.width * ratio))
    canvas.height = Math.max(1, Math.round(image.height * ratio))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('无法处理这张图片。')
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    for (const quality of [0.82, 0.62, 0.38, 0.18]) {
      const data = canvas.toDataURL('image/jpeg', quality)
      if (data.length <= 350_000) return data
    }
    throw new Error('图片内容过大，请先缩小图片。')
  } finally { image.close() }
}

async function pdfText(data: ArrayBuffer) {
  const { getDocumentProxy } = await import('unpdf')
  const pdf = await getDocumentProxy(new Uint8Array(data), { useSystemFonts: false, useWasm: false })
  try {
    let text = ''
    for (let index = 1; index <= Math.min(12, pdf.numPages) && text.length < maxText; index++) {
      const page = await pdf.getPage(index)
      const content = await page.getTextContent()
      text += content.items.map(item => 'str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : '').join('') + '\n'
      page.cleanup()
    }
    return text + (pdf.numPages > 12 ? '\n[已提取前 12 页]' : '')
  } finally { await pdf.loadingTask.destroy() }
}

export async function prepareChatAttachment(file: File): Promise<ChatAttachment> {
  if (file.size === 0 || file.size > maxFileBytes) throw new Error('每个聊天附件限 8 MB，文件不能为空。')
  if (['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return { kind: 'image', name: file.name, data: await prepareImage(file) }
  const extension = file.name.split('.').at(-1)?.toLowerCase()
  let text: string
  if (extension === 'pdf') text = await pdfText(await file.arrayBuffer())
  else if (extension === 'docx') {
    const { extractRawText } = await import('mammoth')
    text = (await extractRawText({ arrayBuffer: await file.arrayBuffer() })).value
  } else if (extension === 'txt' || extension === 'md') text = await file.text()
  else throw new Error('请选择 PNG、JPEG、WebP、PDF、DOCX、TXT 或 Markdown 文件。')
  if (!text.trim()) throw new Error('没有提取到正文。扫描版可以先转文字，或发送截图。')
  return { kind: 'text', name: file.name, data: text.length > maxText ? `${text.slice(0, maxText)}\n[正文已截取]` : text.trim() }
}
