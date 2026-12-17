import type { ReactNode } from 'react'
import type { NavPage } from '../types'

export default function SoftIcon({ name, className = '' }: { name: NavPage | 'spark'; className?: string }) {
  const paths: Record<NavPage | 'spark', ReactNode> = {
    chat: <><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H8l-4 2v-5a7.5 7.5 0 1 1 16-4.5Z"/><path d="M8 10h8M8 14h5"/></>,
    finance: <><rect x="4" y="5" width="16" height="15" rx="4"/><path d="M4 9h16M15 14h5M8 5V3"/></>,
    pomodoro: <><circle cx="12" cy="13" r="8"/><path d="M10 2h4M12 5V2M12 9v4l3 2M18 5l2 2"/></>,
    projects: <><rect x="5" y="4" width="14" height="17" rx="3"/><path d="M9 3h6v4H9zM9 12h6M9 16h4"/></>,
    diary: <><path d="M12 6c-3-2-6-2-9-1v15c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1Zm0 0v15M6 9h3M15 9h3"/></>,
    profile: <><circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/></>,
    spark: <path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5L12 3Z"/>,
  }
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`h-5 w-5 ${className}`}>{paths[name]}</svg>
}
