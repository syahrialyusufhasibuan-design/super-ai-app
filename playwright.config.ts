import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { chromium, defineConfig, devices } from '@playwright/test';

/** Mode offline menguji build produksi (service worker + cache PWA) di port terpisah. */
const OFFLINE = process.env.SUPERAI_OFFLINE === '1';
const BASE_URL = process.env.SUPERAI_URL ?? (OFFLINE ? 'http://127.0.0.1:54498' : 'http://127.0.0.1:54499');

/** Pakai Chromium bawaan Playwright; bila revisinya belum terunduh, ambil build lain di cache. */
function chromiumExecutable(): string | undefined {
  if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE) return process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
  try {
    if (existsSync(chromium.executablePath())) return undefined;
  } catch {
    /* lanjut ke cache */
  }
  const cache =
    process.env.PLAYWRIGHT_BROWSERS_PATH ||
    (process.platform === 'win32'
      ? path.join(process.env.LOCALAPPDATA ?? path.join(homedir(), 'AppData', 'Local'), 'ms-playwright')
      : path.join(homedir(), '.cache', 'ms-playwright'));
  const relatif = [
    'chrome-win64/chrome.exe',
    'chrome-win/chrome.exe',
    'chrome-linux/chrome',
    'chrome-mac/Chromium.app/Contents/MacOS/Chromium',
  ];
  try {
    const dirs = readdirSync(cache)
      .filter((name) => name.startsWith('chromium-'))
      .sort()
      .reverse();
    for (const dir of dirs) {
      for (const rel of relatif) {
        const candidate = path.join(cache, dir, rel);
        if (existsSync(candidate)) return candidate;
      }
    }
  } catch {
    /* pakai bawaan Playwright */
  }
  return undefined;
}

const executable = chromiumExecutable();

/** Cari browser sistem untuk project Chrome/Edge; project hanya dibuat bila browser tersedia. */
function findBrowser(envValue: string | undefined, candidates: string[]): string | undefined {
  if (envValue && existsSync(envValue)) return envValue;
  return candidates.find((candidate) => existsSync(candidate));
}

const chromeExe = findBrowser(
  process.env.CHROME_EXE,
  process.platform === 'win32'
    ? [
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
        path.join(process.env.LOCALAPPDATA ?? path.join(homedir(), 'AppData', 'Local'), 'Google', 'Chrome', 'Application', 'chrome.exe'),
      ]
    : process.platform === 'darwin'
      ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
      : ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/opt/google/chrome/chrome'],
);

const edgeExe = findBrowser(
  process.env.EDGE_EXE,
  process.platform === 'win32'
    ? [
        'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
        'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
      ]
    : process.platform === 'darwin'
      ? ['/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge']
      : ['/usr/bin/microsoft-edge', '/usr/bin/microsoft-edge-stable', '/opt/microsoft/msedge/msedge'],
);

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: OFFLINE ? /offline-pwa\.spec\.ts/ : undefined,
  testIgnore: OFFLINE ? undefined : /offline-pwa\.spec\.ts/,
  timeout: OFFLINE ? 120_000 : 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  outputDir: 'test-results/e2e',
  use: {
    baseURL: BASE_URL,
    headless: true,
    serviceWorkers: OFFLINE ? 'allow' : 'block',
    ...(executable ? { launchOptions: { executablePath: executable } } : {}),
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    ...(!OFFLINE && chromeExe
      ? [
          {
            name: 'chrome',
            testMatch: /video-trim-browsers\.spec\.ts|hapus-hasil\.spec\.ts|settings-drive\.spec\.ts/,
            use: { ...devices['Desktop Chrome'], launchOptions: { executablePath: chromeExe } },
          },
        ]
      : []),
    ...(!OFFLINE && edgeExe
      ? [
          {
            name: 'msedge',
            testMatch: /video-trim-browsers\.spec\.ts|hapus-hasil\.spec\.ts|settings-drive\.spec\.ts/,
            use: { ...devices['Desktop Chrome'], launchOptions: { executablePath: edgeExe } },
          },
        ]
      : []),
  ],

  webServer: {
    command: OFFLINE ? 'npm run build && npx next start -H 127.0.0.1 -p 54498' : 'npm run dev -- -H 127.0.0.1 -p 54499',
    url: BASE_URL,
    reuseExistingServer: !OFFLINE,
    timeout: OFFLINE ? 600_000 : 120_000,
    env: {
      ...process.env,
      TIENS_ADMIN_KEY: process.env.TIENS_ADMIN_KEY ?? 'uji-admin',
    } as Record<string, string>,
  },
});
