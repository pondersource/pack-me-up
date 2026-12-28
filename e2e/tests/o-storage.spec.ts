import { test as base, expect, type Page } from '@playwright/test'
import rsStub from '../rs-stub/playwright.cjs'
import { createFirstList, expectConnected, openLists, openStoragePage } from '../helpers/storage'
import { expandAllSections } from '../helpers/packing-list'

// The app runs here with a stand-in for rs.js, and the test holds the storage.
// P – Storage server has the same journey with the real one.

const test = base.extend(rsStub.fixtures)

const LISTS = '/pack-me-up/packing-lists/'
const TRIP = `${LISTS}trip`

const item = (id: string, itemText: string) => ({
  id, itemText, personId: 'me', personName: 'Me', questionId: '', optionId: '', packed: false, category: 'Clothes',
  lastModified: '2026-01-01T10:00:00.000Z',
})

const trip = {
  id: 'trip', name: 'Weekend in Ghent', createdAt: '2026-01-01T10:00:00.000Z', lastModified: '2026-01-01T10:00:00.000Z',
  items: [item('socks', 'Wool socks'), item('hat', 'Sun hat')],
}

/** Starts a device that is connected already, on the page with all lists. */
async function openConnected(page: Page) {
  await openStoragePage(page)
  await expectConnected(page)
  await openLists(page)
}

async function openTrip(page: Page) {
  await openConnected(page)
  await page.getByRole('heading', { name: trip.name }).click()
  await expandAllSections(page)
}

async function addItem(page: Page, text: string) {
  await page.getByRole('combobox', { name: /^Add an item to/ }).first().fill(text)
  await page.getByRole('button', { name: 'Add', exact: true }).first().click()
  await expect(page.getByText(text, { exact: true })).toBeVisible()
}

const itemTexts = (storage: { json: (path: string) => { items: { itemText: string }[] } }) =>
  storage.json(TRIP).items.map(i => i.itemText).sort()

test.describe('O – Storage', () => {
  test('O1: a new list and the questions are saved, and are on a second device', async ({ page, storage, newDevice }) => {
    await openConnected(page)
    await createFirstList(page, 'Beach Holiday')

    await expect.poll(() => storage.paths(LISTS)).toHaveLength(1)
    const [path] = storage.paths(LISTS)
    const saved = storage.json(path)
    expect(saved).toMatchObject({ id: path.slice(LISTS.length), name: 'Beach Holiday' })
    expect(saved.items.length).toBeGreaterThan(0)
    expect(saved).not.toHaveProperty('_rev')
    expect(storage.contentType(path)).toContain('application/json')
    expect(storage.json('/pack-me-up/question-set').people).toHaveLength(1)

    const other = await newDevice()
    await openConnected(other)
    await other.getByRole('heading', { name: 'Beach Holiday' }).click()
    await expandAllSections(other)
    await expect(other.getByText(saved.items[0].itemText, { exact: true }).first()).toBeVisible()
  })

  test('O2: packing, adding and renaming change the saved list', async ({ page, storage }) => {
    await storage.write(TRIP, trip)
    await openTrip(page)

    await page.getByTitle('Wool socks for Me').click()
    await expect.poll(() => storage.json(TRIP).items.find((i: { id: string }) => i.id === 'socks').packed).toBe(true)
    await addItem(page, 'Rain coat')
    await expect.poll(() => itemTexts(storage)).toEqual(['Rain coat', 'Sun hat', 'Wool socks'])

    await openLists(page)
    await page.getByRole('button', { name: `More actions for ${trip.name}` }).click()
    await page.getByRole('menuitem', { name: 'Rename' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('textbox').fill('Weekend in Bruges')
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect.poll(() => storage.json(TRIP).name).toBe('Weekend in Bruges')
  })

  test('O3: a deleted list leaves the storage and the other device, and stays away', async ({ page, storage, newDevice }) => {
    await storage.write(TRIP, trip)
    const other = await newDevice()
    await openConnected(other)
    await expect(other.getByRole('heading', { name: trip.name })).toBeVisible()

    await openConnected(page)
    await page.getByRole('button', { name: `More actions for ${trip.name}` }).click()
    await page.getByRole('menuitem', { name: 'Delete', exact: true }).click()
    await page.getByRole('button', { name: 'Delete', exact: true }).click()

    await expect.poll(() => storage.paths(LISTS)).toEqual([])
    expect(storage.json('/pack-me-up/deleted-packing-lists').deletions).toMatchObject([{ listId: 'trip' }])
    await expect(other.getByRole('heading', { name: trip.name })).toHaveCount(0)

    await other.reload()
    await expect(other.getByText(/No packing lists found/i)).toBeVisible()
    expect(storage.paths(LISTS)).toEqual([])
  })

  test('O4: a change from elsewhere shows up in the open list', async ({ page, storage }) => {
    await storage.write(TRIP, trip)
    await openTrip(page)
    await expect(page.getByText('Wool socks', { exact: true })).toBeVisible()

    await storage.write(TRIP, { ...trip, lastModified: new Date().toISOString(), items: [...trip.items, item('map', 'City map')] })
    await expect(page.getByText('City map', { exact: true })).toBeVisible()
  })

  test('O5: edits made offline survive a reload and are merged with those from elsewhere', async ({ page, storage }) => {
    await storage.write(TRIP, trip)
    await openTrip(page)

    storage.offline = true
    await addItem(page, 'Rain coat')
    await storage.write(TRIP, { ...trip, lastModified: new Date().toISOString(), items: [...trip.items, item('map', 'City map')] })
    await page.reload()
    await expandAllSections(page)
    await expect(page.getByText('Rain coat', { exact: true })).toBeVisible()
    expect(itemTexts(storage)).toEqual(['City map', 'Sun hat', 'Wool socks'])

    storage.offline = false
    await storage.notify()
    await expect.poll(() => itemTexts(storage)).toEqual(['City map', 'Rain coat', 'Sun hat', 'Wool socks'])
    await expect(page.getByText('City map', { exact: true })).toBeVisible()
  })

  test('O6: disconnecting keeps the lists here, and stops saving them', async ({ page, storage }) => {
    await storage.write(TRIP, trip)
    await openTrip(page)
    await openStoragePage(page)
    await page.getByRole('button', { name: 'Disconnect' }).click()
    await expect(page.getByText('The lists you already have in this browser are added')).toBeVisible()

    await openLists(page)
    await page.getByRole('heading', { name: trip.name }).click()
    await expandAllSections(page)
    await addItem(page, 'Rain coat')
    await page.reload()
    await expandAllSections(page)
    await expect(page.getByText('Rain coat', { exact: true })).toBeVisible()
    expect(storage.json(TRIP)).toEqual(trip)
  })

  test('O7: says so when the storage no longer accepts the app', async ({ page, storage }) => {
    await openStoragePage(page)
    await expectConnected(page)
    storage.unauthorized = true
    await storage.notify()
    await expect(page.getByText('Your storage no longer accepts this app.')).toBeVisible()

    storage.unauthorized = false
    await storage.notify()
    await expect(page.getByText('Your storage no longer accepts this app.')).toHaveCount(0)
  })

  test.describe('without a connection', () => {
    test.use({ connected: false })

    test('O8: lists made before connecting are added to what the storage has', async ({ page, storage }) => {
      await storage.write(TRIP, trip)
      await createFirstList(page, 'Beach Holiday')
      expect(storage.paths(LISTS)).toEqual([TRIP])

      await openStoragePage(page)
      const widget = page.getByTestId('storage-widget')
      await widget.locator('button.rs-choose-rs').click()
      const address = widget.locator('input[name=rs-user-address]')
      await address.fill('someone@else.test')
      await widget.getByRole('button', { name: 'Connect', exact: true }).click()
      await expect(widget).toContainText('not found')
      await address.fill(storage.userAddress)
      await widget.getByRole('button', { name: 'Connect', exact: true }).click()
      await expectConnected(page)

      await expect.poll(() => storage.paths(LISTS).map((path: string) => storage.json(path).name).sort())
        .toEqual(['Beach Holiday', trip.name])
      await openLists(page)
      await expect(page.getByRole('heading', { name: 'Beach Holiday' })).toBeVisible()
      await expect(page.getByRole('heading', { name: trip.name })).toBeVisible()
    })
  })
})
