import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig(({ mode }) => ({
  ...(mode === 'desktop' ? { envDir: false, envPrefix: 'LIFEOS_DESKTOP_UNUSED_', build: { outDir: 'dist-desktop' } } : {}),
  plugins: [
    react(),
    tailwindcss(),
    mode !== 'desktop' && VitePWA({
      registerType: 'prompt',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'Life OS',
        short_name: 'LifeOS',
        description: 'AI-powered personal life management system',
        theme_color: '#f6f3ef',
        background_color: '#f6f3ef',
        display: 'standalone',
        icons: [
          { src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ],
      },
    }),
  ],
}))
