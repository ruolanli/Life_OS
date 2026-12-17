import { useState, useEffect } from 'react'

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: string }>
}

export default function InstallBanner() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null)
  const [show, setShow] = useState(false)

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault()
      setDeferredPrompt(e as BeforeInstallPromptEvent)
      setShow(true)
    }
    window.addEventListener('beforeinstallprompt', handler)
    return () => window.removeEventListener('beforeinstallprompt', handler)
  }, [])

  if (!show) return null

  const install = async () => {
    if (!deferredPrompt) return
    try { await deferredPrompt.prompt(); await deferredPrompt.userChoice }
    finally { setShow(false); setDeferredPrompt(null) }
  }

  return (
    <div className="fixed bottom-24 md:bottom-4 right-4 bg-app-accent text-white px-5 py-3 rounded-xl flex items-center gap-3 z-30">
      <span className="text-sm">安装 Life OS 到桌面</span>
      <button onClick={() => void install().catch(() => setShow(false))} className="bg-white text-app-accent px-3 py-1 rounded-lg text-sm font-medium">
        安装
      </button>
      <button aria-label="关闭安装提示" onClick={() => setShow(false)} className="text-white/70 hover:text-white text-sm">
        ✕
      </button>
    </div>
  )
}
