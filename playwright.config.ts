import { randomUUID } from 'node:crypto';
import { defineConfig } from '@playwright/test';
const password = process.env.E2E_PASSWORD ?? randomUUID();
process.env.E2E_PASSWORD = password;
export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:5181',
    channel: process.platform === 'win32' ? 'msedge' : undefined,
  },
  webServer: [
    {
      command: 'node .server/server/main.js',
      env: {
        ADMIN_EMAIL: 'admin@example.test',
        ADMIN_PASSWORD: password,
        PORT: '3011',
        HOST: '127.0.0.1',
        MONGO_URL: '',
        REDIS_URL: '',
      },
      url: 'http://127.0.0.1:3011/api/health',
    },
    {
      command: 'npm run web -- --port 5181 --host 127.0.0.1 --strictPort',
      env: { API_PORT: '3011' },
      url: 'http://127.0.0.1:5181',
    },
  ],
});
