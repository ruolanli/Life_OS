import { memo, useRef, useState, type MouseEvent } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import rehypeRaw from 'rehype-raw'
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize'
import rehypeKatex from 'rehype-katex'
import rehypeHighlight from 'rehype-highlight'
import { desktop } from '../../lib/desktop'
import { normalizeChatMarkdown } from '../../lib/chat-markdown'
import 'katex/dist/katex.min.css'
import '../../styles/chat-markdown.css'

const schema = {
  ...defaultSchema,
  clobberPrefix: 'chat-',
  tagNames: [...(defaultSchema.tagNames ?? []), 'details', 'summary', 'kbd', 'mark'],
  strip: ['script', 'style', 'iframe', 'object', 'embed', 'template'],
  attributes: {
    ...defaultSchema.attributes,
    code: [['className', /^language-[\w+-]+$/, 'math-inline', 'math-display']],
  },
} satisfies typeof defaultSchema

function webUrl(href: string | undefined) {
  if (!href) return
  try {
    const url = new URL(href)
    if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) return url
  } catch { /* Relative paths are not external chat links. */ }
}

const ChatLink: NonNullable<Components['a']> = ({ href, children, title, id, className, 'aria-label': label }) => {
  const [error, setError] = useState(false)
  const url = webUrl(href)
  const fragment = href?.startsWith('#') && href.length > 1 ? href.slice(1) : undefined
  if (!url && !fragment) return <span>{children}</span>

  function activate(event: MouseEvent<HTMLAnchorElement>) {
    if (fragment) {
      event.preventDefault()
      const message = event.currentTarget.closest('.markdown-body')
      message?.querySelector(`#${CSS.escape(`chat-${fragment}`)}`)?.scrollIntoView({ block: 'nearest' })
    } else if (desktop && url) {
      event.preventDefault()
      void desktop.boards.openLink(url.href).then(result => setError(Boolean(result.error)), () => setError(true))
    }
  }

  return <><a href={url?.href ?? href} id={id} className={className} title={title} aria-label={label}
    target={url ? '_blank' : undefined} rel={url ? 'noopener noreferrer' : undefined} onClick={activate}>{children}</a>
    {error && <span role="status" className="chat-render-hint"> 无法打开链接</span>}</>
}

const ChatImage: NonNullable<Components['img']> = ({ src, alt }) => {
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle')
  const url = webUrl(typeof src === 'string' ? src : undefined)
  if (!url) return alt ? <span>{alt}</span> : null
  if (url.protocol !== 'https:' || state === 'error') return <ChatLink href={url.href}>{state === 'error' ? '图片加载失败，打开原图' : alt || '打开图片'}</ChatLink>
  return state === 'loading'
    ? <img src={url.href} alt={alt ?? ''} referrerPolicy="no-referrer" loading="lazy" onError={() => setState('error')} className="chat-render-image" />
    : <button type="button" className="chat-render-action" title={url.hostname} onClick={() => setState('loading')}>{alt ? `加载图片 · ${alt}` : '加载图片'}</button>
}

const ChatCodeBlock: NonNullable<Components['pre']> = ({ node, children }) => {
  const code = useRef<HTMLPreElement>(null)
  const [copyState, setCopyState] = useState<'idle' | 'done' | 'failed'>('idle')
  const child = node?.children.find(item => item.type === 'element' && item.tagName === 'code')
  const classes = child?.type === 'element' ? child.properties.className : undefined
  const language = Array.isArray(classes) ? classes.find(value => typeof value === 'string' && value.startsWith('language-')) : undefined

  async function copy() {
    try {
      await navigator.clipboard.writeText(code.current?.textContent?.replace(/\n$/, '') ?? '')
      setCopyState('done')
    } catch { setCopyState('failed') }
  }

  return <div className="chat-render-code">
    <div className="chat-render-code-header"><span>{typeof language === 'string' ? language.slice(9) : '代码'}</span><button type="button" className="chat-render-action" onClick={() => void copy()}>{copyState === 'done' ? '已复制' : copyState === 'failed' ? '复制失败，重试' : '复制代码'}</button></div>
    <pre ref={code} tabIndex={0}>{children}</pre>
  </div>
}

const components: Components = {
  a: ChatLink,
  img: ChatImage,
  pre: ChatCodeBlock,
  table: ({ children }) => <div className="chat-render-table" tabIndex={0} role="region" aria-label="表格"><table>{children}</table></div>,
}

export default memo(function ChatMarkdown({ content }: { content: string }) {
  return <ReactMarkdown components={components} remarkPlugins={[remarkGfm, remarkMath]}
    rehypePlugins={[rehypeRaw, [rehypeSanitize, schema], [rehypeKatex, { trust: false, maxSize: 30, maxExpand: 500 }], rehypeHighlight]}>
    {normalizeChatMarkdown(content)}
  </ReactMarkdown>
})
