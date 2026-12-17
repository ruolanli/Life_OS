import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: './tests', timeout: 30_000, fullyParallel: false,
  use: { baseURL: 'http://127.0.0.1:4186', channel: 'chrome', headless: true, trace: 'retain-on-failure' },
  webServer: { command: 'npm run dev -- --host 127.0.0.1 --port 4186 --strictPort', url: 'http://127.0.0.1:4186', reuseExistingServer: false,
    env: { VITE_SUPABASE_URL: 'https://lifeos-test.supabase.co', VITE_SUPABASE_ANON_KEY: 'test-public-key' } },
})

