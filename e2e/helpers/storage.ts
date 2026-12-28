import { expect, type Page } from '@playwright/test'
import { fillPersonRequiredFields } from './wizard'
import { expandAllSections } from './packing-list'

/** Answers the wizard and makes a first list. The list is open afterwards. */
export async function createFirstList(page: Page, name: string): Promise<void> {
    await page.goto('/#/wizard')
    await fillPersonRequiredFields(page)
    await page.getByRole('button', { name: 'Generate My Packing Questions' }).click()
    await page.getByRole('button', { name: 'Create My First Packing List' }).click()
    await page.getByLabel('Packing List Name').fill(name)
    await page.getByRole('button', { name: 'Create Packing List' }).click()
    await expect(page).toHaveURL(/#\/view-lists\/./)
    await expect(page.getByRole('heading', { name })).toBeVisible()
    await expandAllSections(page)
}

/** Opens the page with the storage widget. The app looks for a connection there. */
export async function openStoragePage(page: Page): Promise<void> {
    await page.goto('/#/storage')
    await expect(page.getByTestId('storage-widget').locator('.rs-widget')).toBeVisible()
}

export async function expectConnected(page: Page): Promise<void> {
    await expect(page.getByText('After you disconnect, your lists stay in the storage')).toBeVisible()
}

export async function openLists(page: Page): Promise<void> {
    await page.getByRole('link', { name: 'Lists', exact: true }).click()
    await expect(page).toHaveURL(/#\/view-lists$/)
}
