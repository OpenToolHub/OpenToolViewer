import { defineConfig } from '@playwright/test';

// End-to-end tests run against the production web build (npm run build first).
// Locally you can use an installed browser instead of downloading Playwright's:
// PW_CHANNEL=msedge npm test
export default defineConfig({
  testDir: 'e2e',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  // The video converter uses every core; one test at a time keeps timings honest.
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:4173',
    channel: process.env.PW_CHANNEL || undefined,
    launchOptions: { executablePath: process.env.PW_CHROMIUM || undefined },
    acceptDownloads: true,
    trace: 'off',
  },
  webServer: {
    command: 'npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
  },
});
