import { fromMarkdown } from 'mdast-util-from-markdown'

interface Edit { start: number; end: number; value: string }
interface MarkdownNode {
  type: string
  position?: { start: { offset?: number }; end: { offset?: number } }
  children?: MarkdownNode[]
}

function escaped(source: string, index: number) {
  let cursor = index
  while (cursor > 0 && source[cursor - 1] === '\\') cursor--
  return (index - cursor) % 2 === 1
}

function formattingTokens(source: string, pattern: RegExp) {
  const tokens = [...source.matchAll(pattern)]
    .filter(match => !escaped(source, match.index))
  if (!tokens.length) return tokens

  // Mask the tags at their original offsets so CommonMark can still identify code inside a wrapper.
  let masked = '', cursor = 0
  for (const token of tokens) {
    masked += source.slice(cursor, token.index) + 'x'.repeat(token[0].length)
    cursor = token.index + token[0].length
  }
  const tree = fromMarkdown(masked + source.slice(cursor))
  const ranges: { start: number; end: number }[] = []
  function collect(node: MarkdownNode) {
    const start = node.position?.start.offset
    const end = node.position?.end.offset
    if ((node.type === 'code' || node.type === 'inlineCode') && start !== undefined && end !== undefined) {
      ranges.push({ start, end })
    } else for (const child of node.children ?? []) collect(child)
  }
  collect(tree)
  let range = 0
  return tokens.filter(token => {
    while (range < ranges.length && ranges[range].end <= token.index) range++
    return !ranges[range] || ranges[range].start > token.index
  })
}

/** Split complete message wrappers outside of code. Text outside a wrapper remains readable. */
export function splitChatMessages(source: string): string[] {
  const wrapper = /<\/?message\s*>/gi
  const parts: string[] = []
  let depth = 0, cursor = 0, opening = 0, bodyStart = 0
  for (const token of formattingTokens(source, wrapper)) {
    const start = token.index, end = start + token[0].length
    if (!token[0].startsWith('</')) {
      if (depth === 0) { opening = start; bodyStart = end }
      depth++
    } else if (depth > 0 && --depth === 0) {
      parts.push(source.slice(cursor, opening), source.slice(bodyStart, start))
      cursor = end
    }
  }
  if (!cursor) return [source]
  parts.push(source.slice(cursor))
  return parts.filter(part => part.trim())
}

/** Convert model formatting outside of Markdown code, leaving the stored message intact. */
export function normalizeChatMarkdown(source: string) {
  const tokens = formattingTokens(source, /<\/?message\s*>|\\[()[\]]/gi)
  if (!tokens.length) return source

  const edits: Edit[] = []
  let opening: Edit | undefined
  for (const match of tokens) {
    const start = match.index, end = start + match[0].length, value = match[0]
    if (value.startsWith('<')) {
      edits.push({ start, end, value: '' })
      continue
    }
    const delimiter = value === '\\(' ? ')' : value === '\\[' ? ']' : undefined
    if (delimiter) { opening = { start, end, value: delimiter }; continue }
    if (!opening || value !== `\\${opening.value}`) continue
    const equation = source.slice(opening.end, start)
    if (equation.trim() && (opening.value === ']' || !equation.includes('\n'))) {
      const display = opening.value === ']'
      const lineStart = source.lastIndexOf('\n', opening.start - 1) + 1
      const lineEnd = source.indexOf('\n', end)
      const before = source.slice(lineStart, opening.start)
      const after = source.slice(end, lineEnd < 0 ? source.length : lineEnd)
      const displayOpen = `${before.trim() ? '\n\n' : ''}$$${equation.startsWith('\n') ? '' : '\n'}`
      const displayClose = `${equation.endsWith('\n') ? '' : '\n'}$$${after.trim() ? '\n\n' : ''}`
      edits.push({ ...opening, value: display ? displayOpen : '$' }, { start, end, value: display ? displayClose : '$' })
    }
    opening = undefined
  }

  let output = ''
  let cursor = 0
  for (const edit of edits.sort((a, b) => a.start - b.start)) {
    output += source.slice(cursor, edit.start) + edit.value
    cursor = edit.end
  }
  return output + source.slice(cursor)
}
