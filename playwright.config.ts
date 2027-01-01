import { defineConfig, devices } from '@playwright/test';

/** Browser tests. Run them with `npm run test:browser`. They need Google Chrome. */
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  // Each worker is a whole browser, so this keeps memory use down
  workers: 2,
  reporter: 'list',
  // Chrome can take over 5 seconds to convert a photo when the computer is busy
  expect: { timeout: 15_000 },
  use: { baseURL: 'http://localhost:3000', channel: 'chrome', actionTimeout: 10_000 },
  projects: [
    { name: 'computer', use: { ...devices['Desktop Chrome'], channel: 'chrome' } },
    { name: 'phone', use: { ...devices['Pixel 7'], channel: 'chrome' } },
  ],
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:3000/tools/travel-claim',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
