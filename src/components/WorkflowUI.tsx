import type { ReactNode } from 'react'

export const fieldClass = 'w-full min-w-0 rounded-2xl bg-app-bg px-4 py-3 text-sm text-app-text outline-none focus:ring-2 focus:ring-app-accent/40'
export const primaryClass = 'inline-flex items-center justify-center gap-2 rounded-full bg-app-accent px-5 py-2.5 text-sm font-medium text-white hover:bg-app-accentHover disabled:opacity-50'
export const secondaryClass = 'rounded-full bg-app-surfaceAlt px-4 py-2.5 text-sm text-app-textDim hover:text-app-text disabled:opacity-50'

export function WorkflowHeader({ eyebrow, title, description, action }: { eyebrow: string; title: string; description: string; action?: ReactNode }) {
  return <header className="flex flex-wrap items-center justify-between gap-4 px-5 py-5 md:px-9 md:py-7">
    <div><p className="mb-2 text-[10px] tracking-[.2em] text-app-textMuted">{eyebrow}</p><h1 className="text-xl font-semibold tracking-tight md:text-2xl">{title}</h1><p className="mt-2 text-xs leading-relaxed text-app-textDim">{description}</p></div>
    {action}
  </header>
}

export function Panel({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-[28px] bg-app-border/30 p-1.5 ${className}`}><div className="rounded-[23px] bg-app-surface p-5 shadow-[inset_0_1px_1px_rgba(255,255,255,.8)] md:p-6">{children}</div></div>
}

export function Notice({ children, retry }: { children: ReactNode; retry?: () => void }) {
  return <div role="alert" className="rounded-2xl bg-app-surfaceAlt px-4 py-3 text-sm leading-relaxed text-app-textDim"><span>{children}</span>{retry && <button type="button" onClick={retry} className="ml-3 underline underline-offset-4">重试</button>}</div>
}

export function EmptyState({ symbol, title, children }: { symbol: ReactNode; title: string; children: ReactNode }) {
  return <div className="px-4 py-14 text-center"><div className="mx-auto mb-5 grid h-14 w-14 place-items-center rounded-2xl bg-app-surfaceAlt text-app-accent">{symbol}</div><h2 className="text-base font-medium">{title}</h2><p className="mx-auto mt-3 max-w-xs text-sm leading-relaxed text-app-textDim">{children}</p></div>
}
