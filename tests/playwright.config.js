import { copyFileSync } from 'node:fs';
import { defineConfig } from '@playwright/test';

// The emulator only reads rules from its own folder. Every worker loads this file again, but only the main process may
// copy, before the emulator starts: the emulator watches its rules, and could read them while they are still empty.
if (process.env.TEST_WORKER_INDEX === undefined)
  copyFileSync(new URL('../firestore.rules', import.meta.url), new URL('firestore.rules', import.meta.url));

const BROWSERS = {
  chrome: {
    browserName: 'chromium',
    channel: 'chrome', // the Chrome that is installed, also on GitHub's machines
    launchOptions: { args: ['--mute-audio', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-accelerated-2d-canvas'] },
  },
  firefox: {
    browserName: 'firefox',
    launchOptions: { firefoxUserPrefs: { 'media.volume_scale': '0.0', 'media.autoplay.default': 0 } },
  },
  webkit: { browserName: 'webkit' }, // Safari's engine
};
BROWSERS['chrome-without-webgl'] = { ...BROWSERS.chrome, noWebGL: true };

const COMPUTER = { viewport: { width: 1440, height: 860 } };
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
// Playwright can't pretend that Firefox is on a phone, so there it is a small window with touch.
const SMALL = { viewport: PHONE.viewport, hasTouch: true };
// These don't depend on the size of the screen, so they run once in every browser.
const ANY_SIZE = /(accounts|coach|offline)\.spec\.js/;
const NO_PAGE = /rules\.spec\.js/; // talks to the database only, so it runs once
const projects = Object.entries(BROWSERS).flatMap(([name, use]) => [
  { name: `${name}-computer`, testIgnore: name === 'chrome' ? [] : NO_PAGE, use: { ...use, ...COMPUTER } },
  {
    name: `${name}-phone`,
    testIgnore: [ANY_SIZE, NO_PAGE],
    use: { ...use, ...(name === 'firefox' ? SMALL : PHONE) },
  },
]);

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  workers: process.env.CI ? 2 : 3,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: { trace: 'retain-on-failure' },
  projects,
  // Firebase's own emulator, with a made-up project. The real one is never contacted.
  webServer: {
    command: 'firebase emulators:start --project demo-procrastimate --only auth,firestore',
    wait: { stdout: /All emulators ready/ }, // its accounts answer before its database does
    // Without time to stop, the emulator leaves its database running.
    gracefulShutdown: { signal: 'SIGINT', timeout: 15_000 },
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
