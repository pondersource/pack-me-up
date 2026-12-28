import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

export const CSS_PORT = 4001
export const CSS_ISSUER = `http://localhost:${CSS_PORT}`
export const TEST_EMAIL = 'test@example.com'
export const TEST_PASSWORD = 'test1234'
export const TEST_POD_NAME = 'testuser'
export const SCHEMA_COMPAT_EMAIL = 'schema-compat@example.com'
export const SCHEMA_COMPAT_PASSWORD = 'test1234'
export const SCHEMA_COMPAT_POD_NAME = 'schemacompat'
export const COLLAB_EMAIL = 'collab@example.com'
export const COLLAB_PASSWORD = 'test1234'
export const COLLAB_POD_NAME = 'collabuser'
// Per-suite dedicated pod users — prevents concurrent suites from corrupting shared pod state.
export const FUSER_EMAIL = 'fuser@example.com'
export const FUSER_PASSWORD = 'test1234'
export const FUSER_POD_NAME = 'fuser'
export const GUSER_EMAIL = 'guser@example.com'
export const GUSER_PASSWORD = 'test1234'
export const GUSER_POD_NAME = 'guser'
export const HUSER_EMAIL = 'huser@example.com'
export const HUSER_PASSWORD = 'test1234'
export const HUSER_POD_NAME = 'huser'
export const LUSER_EMAIL = 'luser@example.com'
export const LUSER_PASSWORD = 'test1234'
export const LUSER_POD_NAME = 'luser'
// J's one data-writing test needs a pod nobody else touches: E, J and Z share
// `testuser`, and a suite that writes there breaks the ones that assume it empty.
export const JUSER_EMAIL = 'juser@example.com'
export const JUSER_PASSWORD = 'test1234'
export const JUSER_POD_NAME = 'juser'
// N exercises invite links, which need two Pods that no other suite touches:
// the invitee's WebID is written into the inviter's Pod and then granted access
// to everything in it.
export const NUSER_EMAIL = 'nuser@example.com'
export const NUSER_PASSWORD = 'test1234'
export const NUSER_POD_NAME = 'nuser'
export const NINVITEE_EMAIL = 'ninvitee@example.com'
export const NINVITEE_PASSWORD = 'test1234'
export const NINVITEE_POD_NAME = 'ninvitee'
export const MUSER_EMAIL = 'muser@example.com'
export const MUSER_PASSWORD = 'test1234'
export const MUSER_POD_NAME = 'muser'
export const CSS_PID_FILE = path.join(__dirname, '.e2e-css-pid')
export const APP_URL = 'http://localhost:4173'
// The same app with a stand-in for rs.js, see e2e/rs-stub/README.md.
const STUB_APP_PORT = 8351
const STUB_APP_DIR = 'node_modules/.cache/rs-stub-app'
// A real remoteStorage server, for the test that uses the real rs.js.
const STORAGE_SERVER_PORT = 8352
export const STORAGE_SERVER_URL = `http://localhost:${STORAGE_SERVER_PORT}`

// Use local pre-installed Chromium if present (dev environment);
// in CI Playwright downloads its own browser when this is undefined.
const localChromium = process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'
const executablePath = existsSync(localChromium) ? localChromium : undefined

const launchOptions = {
  executablePath,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
}
/** A browser that only reaches this computer. */
export const localOnlyLaunchOptions = {
  ...launchOptions,
  args: [
    ...launchOptions.args,
    '--no-proxy-server',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1',
  ],
}

export default defineConfig({
  testDir: './e2e/tests',
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  globalSetup: './e2e/global-setup.ts',
  globalTeardown: './e2e/global-teardown.ts',
  timeout: 120_000,
  use: {
    baseURL: APP_URL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    launchOptions,
  },
  projects: [
    {
      name: 'chromium',
      testIgnore: 'o-storage.spec.ts',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'rs-stub',
      testMatch: 'o-storage.spec.ts',
      use: {
        ...devices['Desktop Chrome'],
        baseURL: `http://localhost:${STUB_APP_PORT}`,
        serviceWorkers: 'block',
        launchOptions: localOnlyLaunchOptions,
      },
    },
  ],
  webServer: [
    {
      command: 'npm run preview',
      url: APP_URL,
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
    {
      command: `npx vite build --outDir ${STUB_APP_DIR} && npx vite preview --outDir ${STUB_APP_DIR} --port ${STUB_APP_PORT} --strictPort`,
      env: { RS_STUB: '1' },
      url: `http://localhost:${STUB_APP_PORT}`,
      timeout: 120_000,
    },
    {
      command: `node e2e/rs-stub/storage-server.cjs ${STORAGE_SERVER_PORT}`,
      url: `http://127.0.0.1:${STORAGE_SERVER_PORT}`,
    },
  ],
})
