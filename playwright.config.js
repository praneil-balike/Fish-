import { defineConfig } from '@playwright/test';
export default defineConfig({ testDir: './tests/e2e', timeout: 45_000, workers: 1, retries: 0,
  use: { baseURL: 'http://127.0.0.1:3007', channel: 'chrome', headless: true },
  webServer: { command: 'npm start', url: 'http://127.0.0.1:3007/api/health', env: { PORT: '3007' }, reuseExistingServer: false, timeout: 20_000 } });
