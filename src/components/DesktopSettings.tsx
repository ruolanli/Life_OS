import { useEffect, useState, type FormEvent } from 'react'
import { desktop, type ModelSettings } from '../lib/desktop'

const empty: ModelSettings = { endpoint: '', model: '', hasKey: false }

export default function DesktopSettings() {
  const [saved, setSaved] = useState(empty)
  const [endpoint, setEndpoint] = useState('')
  const [model, setModel] = useState('')
  const [apiKey, setApiKey] = useState('')
  const [clearKey, setClearKey] = useState(false)
  const [busy, setBusy] = useState(false)
  const [ready, setReady] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let current = true
    desktop!.getModel().then(({ data, error }) => {
      if (!current) return
      if (error || !data) { setError(error?.message || '无法读取模型设置。'); return }
      setSaved(data); setEndpoint(data.endpoint); setModel(data.model); setReady(true)
    }).catch(() => { if (current) setError('无法读取模型设置。') })
    return () => { current = false }
  }, [])

  async function run(action: () => Promise<void>) {
    if (busy) return
    setBusy(true); setError(''); setNotice('')
    try { await action() }
    catch (issue) { setError(issue instanceof Error ? issue.message : '操作失败，请重试。') }
    finally { setBusy(false) }
  }

  function save(event: FormEvent) {
    event.preventDefault()
    void run(async () => {
      const { data, error } = await desktop!.saveModel({ endpoint, model, apiKey, clearKey })
      if (error || !data) throw new Error(error?.message || '保存失败。')
      setSaved(data); setEndpoint(data.endpoint); setModel(data.model)
      setApiKey(''); setClearKey(false); setNotice('模型设置已保存。')
    })
  }

  function backup(restore: boolean) {
    void run(async () => {
      const { data, error } = await (restore ? desktop!.restoreBackup() : desktop!.exportBackup())
      if (error) throw new Error(error.message)
      if (data && restore) window.location.reload()
      if (data && !restore) setNotice('本机记录已导出。')
    })
  }

  return <div className="h-full overflow-y-auto p-5 md:p-10">
    <div className="mx-auto max-w-2xl space-y-5">
      <h1 className="text-2xl font-semibold">设置</h1>
      {error && <p role="alert" className="form-error">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <section className="cute-card space-y-3 rounded-3xl p-5">
        <h2 className="text-lg font-semibold">模型 API</h2>
        <p className="text-sm text-app-textDim">使用支持工具调用的 OpenAI 兼容接口。云端模型会收到相关对话和工具结果。</p>
        <form className="auth-form" onSubmit={save}>
          <label>API 地址<input type="url" placeholder="https://你的服务商/v1" value={endpoint} onChange={event => setEndpoint(event.target.value)} required disabled={!ready || busy} /></label>
          <label>模型名<input value={model} onChange={event => setModel(event.target.value)} required disabled={!ready || busy} /></label>
          <label>API Key<input type="password" autoComplete="off" placeholder={saved.hasKey ? '当前地址的密钥已保存' : '本机模型可留空'} value={apiKey} onChange={event => setApiKey(event.target.value)} disabled={!ready || busy || clearKey} /></label>
          {saved.hasKey && <label className="flex items-center gap-2"><input className="!w-auto" type="checkbox" checked={clearKey} disabled={busy} onChange={event => { setClearKey(event.target.checked); setApiKey('') }} />清除已保存的密钥</label>}
          <button type="submit" className="primary-button" disabled={!ready || busy}>保存模型设置</button>
        </form>
      </section>
      <section className="cute-card space-y-3 rounded-3xl p-5">
        <h2 className="text-lg font-semibold">数据备份</h2>
        <p className="text-sm text-app-textDim">备份包含本机生活记录。备份文件为明文 JSON，模型设置和密钥单独保存。</p>
        <div className="flex flex-wrap gap-3">
          <button className="primary-button" disabled={busy} onClick={() => backup(false)}>导出备份</button>
          <button className="text-button" disabled={busy} onClick={() => backup(true)}>从备份恢复</button>
        </div>
      </section>
    </div>
  </div>
}
