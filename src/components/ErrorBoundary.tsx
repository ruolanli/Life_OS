import { Component, type ErrorInfo, type ReactNode } from 'react'

export default class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error('Life OS render error', error, info.componentStack) }
  render() {
    if (this.state.failed) return <div className="recovery-screen" role="alert"><div className="auth-card">
      <span className="page-eyebrow">LIFE OS · 稍作停留</span><h1>这里需要重新整理一下。</h1>
      <p>页面遇到了意外。已保存的记录不会受影响，刷新后可以继续。</p>
      <button className="primary-button" onClick={() => window.location.reload()}>重新打开 <span>↗</span></button>
    </div></div>
    return this.props.children
  }
}
