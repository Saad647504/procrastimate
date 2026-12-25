import { copyFileSync } from 'node:fs';
import { defineConfig } from '@playwright/test';

// The emulator only reads rules from its own folder.
copyFileSync(new URL('../firestore.rules', import.meta.url), new URL('firestore.rules', import.meta.url));

const chrome = {
  browserName: 'chromium',
  channel: 'chrome', // the Chrome that is installed, also on GitHub's machines
  launchOptions: { args: ['--mute-audio', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
};
// These don't depend on the size of the screen, so they run once.
const ONCE = /(accounts|coach|offline|rules)\.spec\.js/;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  workers: process.env.CI ? 2 : 3,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: { trace: 'retain-on-failure' },
  projects: [
    { name: 'computer', use: { ...chrome, viewport: { width: 1440, height: 860 } } },
    {
      name: 'phone',
      testIgnore: ONCE,
      use: { ...chrome, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
    },
  ],
  // Firebase's own emulator, with a made-up project. The real one is never contacted.
  webServer: {
    command: 'firebase emulators:start --project demo-procrastimate --only auth,firestore',
    url: 'http://127.0.0.1:9099',
    // Without time to stop, the emulator leaves its database running.
    gracefulShutdown: { signal: 'SIGINT', timeout: 15_000 },
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
