import { test, expect } from '@playwright/test'
import { localOnlyLaunchOptions, STORAGE_SERVER_URL } from '../../playwright.config'
import { connect, signUp } from '../rs-stub/real.cjs'
import { createFirstList, expectConnected, openLists, openStoragePage } from '../helpers/storage'

// The only test of the storage with the real rs.js and a real storage server.

test.use({ serviceWorkers: 'block', launchOptions: localOnlyLaunchOptions })

test('P1: a list made before connecting reaches the storage and a fresh browser', async ({ page, browser, request }) => {
  const account = await signUp(request, STORAGE_SERVER_URL)
  await createFirstList(page, 'Beach Holiday')
  await openStoragePage(page)
  await connect(page, account)
  await expectConnected(page)

  const context = await browser.newContext()
  const fresh = await context.newPage()
  await openStoragePage(fresh)
  await connect(fresh, account)
  await expectConnected(fresh)
  await openLists(fresh)
  // rs.js looks for changes every ten seconds.
  await expect(fresh.getByRole('heading', { name: 'Beach Holiday' })).toBeVisible({ timeout: 40_000 })
  await context.close()
})
