import { Activity, lazy, Suspense, useEffect, useState } from 'react'
import Sidebar from './Sidebar'
import InstallBanner from './InstallBanner'
import ErrorBoundary from './ErrorBoundary'
import { useProfile } from '../hooks/useProfile'
import type { NavPage } from '../types'
import { desktop } from '../lib/desktop'

export type WorkspacePage = NavPage | 'settings' | 'boards' | 'companion'

const pages = {
  chat: lazy(() => import('./Chat/ChatPage')),
  finance: lazy(() => import('./Finance/FinancePage')),
  pomodoro: lazy(() => import('./Pomodoro/PomodoroPage')),
  projects: lazy(() => import('./Projects/ProjectsPage')),
  diary: lazy(() => import('./Diary/DiaryPage')),
  profile: lazy(() => import('./Profile/ProfilePage')),
  settings: lazy(() => import('./DesktopSettings')),
  boards: lazy(() => import('./Boards/BoardsPage')),
  companion: lazy(() => import('./CompanionPage')),
}
const labels: Record<WorkspacePage, string> = { chat: '陪我聊聊', finance: '小小账本', pomodoro: '专注时光', projects: '我的计划', diary: '生活手记', profile: '关于我', settings: '设置', boards: '我的版面', companion: 'AI 家园' }
function readPage(): WorkspacePage {
  const page = window.location.hash.replace(/^#\/?/, '').split(/[/?]/, 1)[0]
  return Object.hasOwn(pages, page) && (!['settings', 'boards', 'companion'].includes(page) || desktop) ? page as WorkspacePage : 'chat'
}
export default function Layout() {
  const [currentPage, setCurrentPage] = useState<WorkspacePage>(readPage)
  const [visited, setVisited] = useState<Set<WorkspacePage>>(() => new Set([readPage()]))
  const [online, setOnline] = useState(navigator.onLine)
  const { profile } = useProfile()
  useEffect(() => {
    const navigate = () => { const page = readPage(); setCurrentPage(page); setVisited(prev => new Set([...prev, page])) }
    const connection = () => setOnline(navigator.onLine)
    window.addEventListener('hashchange', navigate)
    window.addEventListener('online', connection)
    window.addEventListener('offline', connection)
    return () => { window.removeEventListener('hashchange', navigate); window.removeEventListener('online', connection); window.removeEventListener('offline', connection) }
  }, [])
  useEffect(() => { document.title = `${labels[currentPage]} · Life OS` }, [currentPage])
  const navigate = (page: WorkspacePage) => { window.location.hash = `/${page}` }

  return <div className="app-shell min-h-[100dvh] bg-app-bg text-app-text">
    <a className="skip-link" href="#workspace-content" onClick={e => { e.preventDefault(); document.getElementById('workspace-content')?.focus() }}>跳到主要内容</a>
    <div className="workspace-layout flex h-[100dvh] min-h-0 gap-4 p-3 md:gap-6 md:p-5">
      <Sidebar currentPage={currentPage} onNavigate={navigate} profile={profile} />
      <main id="workspace-content" tabIndex={-1} className="workspace-main cute-card min-w-0 flex-1 overflow-hidden rounded-[28px] p-1.5 ring-1 ring-white/80 md:rounded-[36px]">
        <div className="workspace-core h-full min-h-0 overflow-hidden rounded-[22px] bg-app-surface/82 md:rounded-[30px]">
          {!desktop && !online && <div className="connection-banner" role="status">网络已断开。请保留当前页面，连接恢复后再保存。</div>}
          <div className="workspace-pages">
            {[...visited].map(page => {
              const Page = pages[page]
              return <Activity key={page} mode={currentPage === page ? 'visible' : 'hidden'}>
                <div className="workspace-page" data-page={page}><ErrorBoundary><Suspense fallback={<div className="page-loading" role="status"><span />正在整理你的空间…</div>}><Page userAvatar={profile.avatar} /></Suspense></ErrorBoundary></div>
              </Activity>
            })}
          </div>
        </div>
      </main>
    </div>
    {!desktop && <InstallBanner />}
  </div>
}
