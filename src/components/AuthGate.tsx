import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { isConfigured, supabase } from '../lib/supabase'
import ThemeSwitcher from './ThemeSwitcher'
import SoftIcon from './SoftIcon'

export default function AuthGate({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<'loading' | 'signed-out' | 'ready' | 'denied'>('loading')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const generation = useRef(0)

  const checkAccess = useCallback(async () => {
    const version = ++generation.current
    try {
      const { data, error: sessionError } = await supabase.auth.getSession()
      if (sessionError) throw sessionError
      if (!data.session) { if (version === generation.current) setStatus('signed-out'); return }
      const { data: allowed, error: accessError } = await supabase.rpc('is_workspace_owner')
      if (version !== generation.current) return
      if (accessError) {
        setError('暂时无法确认空间权限。请检查网络；首次使用请先完成 README 中的数据库初始化。')
        setStatus('denied')
      } else { setStatus(allowed === true ? 'ready' : 'denied'); setError(allowed ? '' : '这个账号尚未被设为此私人空间的主人。请在数据库中配置空间所有者。') }
    } catch { if (version === generation.current) { setError('连接暂时不可用，请检查网络后重试。'); setStatus('signed-out') } }
  }, [])

  useEffect(() => {
    if (!isConfigured) return
    const requestGeneration = generation
    void checkAccess()
    const { data: { subscription } } = supabase.auth.onAuthStateChange(() => {
      // Do not await another Auth call inside Supabase's auth-state lock.
      window.setTimeout(() => void checkAccess(), 0)
    })
    return () => { requestGeneration.current++; subscription.unsubscribe() }
  }, [checkAccess])

  const login = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    setBusy(true); setError('')
    try {
      const { error: loginError } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
      if (loginError) { setError('登录未成功，请检查邮箱和密码，或稍后重试。'); return }
      setPassword(''); await checkAccess()
    } catch { setError('网络连接失败，请稍后重试。') }
    finally { setBusy(false) }
  }

  if (isConfigured && status === 'ready') return children
  return <main className="entry-shell">
    <div className="entry-brand"><span className="brand-mark"><SoftIcon name="spark" /></span><strong>Life OS<span>.</span></strong></div>
    <section className="entry-story">
      <span className="page-eyebrow">A LITTLE SPACE, ALL YOURS</span>
      <h1>把生活，<br />慢慢过成<span>喜欢的样子。</span></h1>
      <p>安放思绪，收藏日常。<br />从一个小小的计划，到更从容的每一天。</p>
      <div className="entry-orbit" aria-hidden="true"><span>✦</span><div>给自己<br /><em>一点空间</em></div><span>✧</span></div>
      <div className="entry-details"><span>01 / 陪伴与记录</span><span>02 / 计划与专注</span><span>03 / 每一份收支</span></div>
    </section>
    <div className="auth-bezel"><section className="auth-card" aria-label="登录私人空间">
      <span className="page-eyebrow">YOUR PRIVATE CORNER</span>
      <h2>{!isConfigured ? '准备好你的生活空间' : '欢迎回来。'}</h2>
      <p>{!isConfigured ? '先连接你自己的数据空间，生活里的每一笔记录才有地方安放。' : '登录后，接着写属于你的故事。'}</p>
      {!isConfigured ? <div className="setup-note"><p>在项目根目录复制 .env.example 为 .env，填入 Supabase 地址与公开密钥。</p><p>按照 README 初始化数据库与账号，然后重启开发服务。</p></div>
        : status === 'loading' ? <p role="status" className="auth-status">正在打开你的空间…</p>
        : status === 'denied' ? <div className="space-y-4"><p role="alert" className="form-error">{error}</p><button className="primary-button" onClick={() => void checkAccess()}>重试 <span>↗</span></button><button className="text-button" onClick={async () => { await supabase.auth.signOut(); setStatus('signed-out'); setError('') }}>换一个账号</button></div>
        : <form onSubmit={login} className="auth-form">
          <label>邮箱<input type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" /></label>
          <label>密码<input type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} placeholder="输入你的密码" /></label>
          {error && <p role="alert" className="form-error">{error}</p>}
          <button className="primary-button" type="submit" disabled={busy}>{busy ? '正在连接…' : '进入我的空间'}<span>↗</span></button>
          <p className="auth-hint">仅空间主人可访问。首次使用，请按 README 创建账号；忘记密码可由 Supabase 管理端重置。</p>
        </form>}
      <div className="auth-theme"><ThemeSwitcher /></div>
    </section></div>
    <footer className="entry-footer">LIFE OS · 留一点时间，好好生活。<span>一个属于自己的地方</span></footer>
  </main>
}
