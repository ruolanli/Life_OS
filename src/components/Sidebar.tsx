import Clock from './Clock'
import ThemeSwitcher from './ThemeSwitcher'
import SoftIcon from './SoftIcon'
import type { NavPage, Profile } from '../types'
import { supabase } from '../lib/supabase'
import { useState } from 'react'
import { desktop } from '../lib/desktop'
import type { WorkspacePage } from './Layout'

interface Props { currentPage: WorkspacePage; onNavigate: (page: WorkspacePage) => void; profile: Profile }
const items: { page: NavPage; label: string; subtitle: string }[] = [
  { page: 'chat', label: '陪我聊聊', subtitle: '一起整理思绪' },
  { page: 'projects', label: '我的计划', subtitle: '让小目标慢慢发生' },
  { page: 'pomodoro', label: '专注时光', subtitle: '一次只做好一件事' },
  { page: 'diary', label: '生活手记', subtitle: '收藏平凡的小瞬间' },
  { page: 'finance', label: '小小账本', subtitle: '照顾每一份收支' },
  { page: 'profile', label: '关于我', subtitle: '认识更完整的自己' },
]
export default function Sidebar({ currentPage, onNavigate, profile }: Props) {
  const [signingOut, setSigningOut] = useState(false)
  const [accountError, setAccountError] = useState('')
  const signOut = async () => {
    if (!window.confirm('退出当前空间？未保存的表单内容会丢失，进行中的专注会保留在此设备。')) return
    setSigningOut(true)
    try { const { error } = await supabase.auth.signOut(); if (error) setAccountError('退出失败，请重试。') }
    catch { setAccountError('退出失败，请重试。') }
    finally { setSigningOut(false) }
  }
  return <aside className="life-sidebar">
    <div className="brand-block"><span className="brand-mark"><SoftIcon name="spark" /></span><div className="sidebar-copy"><strong>Life OS<span className="brand-dot">.</span></strong><p>把日子，过成喜欢的样子</p></div></div>
    <div className="sidebar-clock sidebar-copy"><Clock /></div>
    <nav className={`life-nav${desktop ? ' life-nav-desktop' : ''}`} aria-label="主导航">
      <p className="nav-caption sidebar-copy">我的生活空间 <span>✧</span></p>
      {items.map(({ page, label, subtitle }) => <button key={page} title={label} aria-label={label} aria-current={currentPage === page ? 'page' : undefined} onClick={() => onNavigate(page)} className={`life-nav-item ${currentPage === page ? 'is-active' : ''}`}>
        <span className={`nav-icon icon-${page}`}><SoftIcon name={page} /></span><span className="sidebar-copy"><span className="nav-label">{label}</span><span className="nav-subtitle">{subtitle}</span></span><span className="nav-active-dot sidebar-copy" />
      </button>)}
      {desktop && <button title="我的版面" aria-label="我的版面" aria-current={currentPage === 'boards' ? 'page' : undefined} onClick={() => onNavigate('boards')} className={`life-nav-item ${currentPage === 'boards' ? 'is-active' : ''}`}>
        <span className="nav-icon icon-boards" aria-hidden="true"><svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.3"><rect x="3.5" y="4.5" width="17" height="15" rx="3"/><path d="M10 5v14m.5-7h9.5"/></svg></span><span className="sidebar-copy"><span className="nav-label">我的版面</span><span className="nav-subtitle">按你的方式整理</span></span><span className="nav-active-dot sidebar-copy" />
      </button>}
      {desktop && <button title="AI 家园" aria-label="AI 家园" aria-current={currentPage === 'companion' ? 'page' : undefined} onClick={() => onNavigate('companion')} className={`life-nav-item ${currentPage === 'companion' ? 'is-active' : ''}`}>
        <span className="nav-icon icon-companion" aria-hidden="true">⌂</span><span className="sidebar-copy nav-label">AI 家园</span><span className="nav-active-dot sidebar-copy" />
      </button>}
      {desktop && <button title="设置" aria-label="设置" aria-current={currentPage === 'settings' ? 'page' : undefined} onClick={() => onNavigate('settings')} className={`life-nav-item ${currentPage === 'settings' ? 'is-active' : ''}`}>
        <span aria-hidden="true" className="nav-icon icon-profile">⚙</span><span className="sidebar-copy nav-label">设置</span><span className="nav-active-dot sidebar-copy" />
      </button>}
    </nav>
    <div className="sidebar-note sidebar-copy"><span>🌱</span><p>不用一下子变得很厉害。<br/>今天也可以，慢慢来。</p></div>
    <div className="sidebar-theme sidebar-copy"><ThemeSwitcher /></div>
    <div className="sidebar-user"><button title="打开我的资料" aria-label="打开我的资料" onClick={() => onNavigate('profile')} className="user-avatar">{profile.avatar ? <img src={profile.avatar} alt="我的头像" /> : 'S'}</button><div className="sidebar-copy"><strong>我的私人空间</strong><p>每一天，都向自己靠近一点</p></div>{!desktop && <button className="sign-out" title="退出登录" aria-label="退出登录" disabled={signingOut} onClick={signOut}>↪</button>}</div>
    {accountError && <p role="alert" className="form-error">{accountError}</p>}
  </aside>
}
