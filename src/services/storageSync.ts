import type { PackingAppDatabase } from './database'
import type { PackMeUpStore } from './storageModule'
import { mergePackingLists } from '../utils/mergePackingLists'
import { mergeQuestionSets } from '../utils/mergeQuestionSets'
import {
    deletionsById,
    emptyDeletedPackingLists,
    isNewerThanDeletion,
    mergeDeletedPackingLists,
    pruneDeletions,
    registriesEqual,
    withoutDeletion,
} from '../utils/packingListDeletions'

/**
 * A document as text that is the same for the same content. The app's merges
 * keep the order of the local copy, so two devices can hold the same documents
 * in another order; that must not count as a change, or they would go on
 * answering each other's saves.
 */
function contentOf(document: object): string {
    const normalise = (value: unknown): unknown => {
        if (Array.isArray(value)) {
            const items = value.map(normalise)
            const id = (item: unknown) => (item as { id?: unknown } | null)?.id
            return items.every(item => typeof id(item) === 'string')
                ? items.sort((a, b) => String(id(a)) < String(id(b)) ? -1 : 1)
                : items
        }
        if (typeof value === 'object' && value !== null) {
            return Object.fromEntries(Object.entries(value)
                .filter(([key, v]) => v !== undefined && !(key === 'deletedItems' && Array.isArray(v) && v.length === 0))
                .sort(([a], [b]) => a < b ? -1 : 1)
                .map(([key, v]) => [key, normalise(v)]))
        }
        return value
    }
    return JSON.stringify(normalise({ ...document, _id: undefined, _rev: undefined }))
}

/** Merges two copies with the app's own rules, and says which side still needs the result. */
function resolve<T extends { lastModified?: string }>(
    local: T | null,
    stored: T | null,
    merge: (local: T, stored: T) => T,
): { document: T, saveLocally: boolean, store: boolean } | null {
    if (!local && !stored) return null
    if (!local || !stored) return { document: (local ?? stored)!, saveLocally: !local, store: !stored }

    const document = merge(local, stored)
    const content = contentOf(document)
    const saveLocally = content !== contentOf(local)
    const store = content !== contentOf(stored)
    // Edits from both sides: a new version, which pages and other devices only
    // pick up when it is newer than the one they have.
    if (saveLocally && store) {
        const newest = Math.max(...[local, stored].map(d => new Date(d.lastModified ?? 0).getTime() || 0))
        document.lastModified = new Date(Math.max(Date.now(), newest + 1)).toISOString()
    }
    return { document, saveLocally, store }
}

/**
 * Brings this browser's database and a connected storage to the same state, in
 * both directions. The counterpart of `syncAllDataFromPod`, with the same rules
 * for newer copies and deleted lists. Safe to run at any time: when both sides
 * already agree it writes nothing.
 *
 * Returns whether the database changed, so that open pages can read it again.
 */
export async function syncWithStorage(db: PackingAppDatabase, storage: PackMeUpStore): Promise<boolean> {
    let changed = false
    const stored = await storage.readAll()

    // ── Question set ─────────────────────────────────────────────────────────
    const localQuestionSet = await db.getQuestionSet().catch((err: { name?: string }) => {
        if (err?.name === 'not_found') return null
        throw err
    })
    const questionSet = resolve(localQuestionSet, stored.questionSet, mergeQuestionSets)
    if (questionSet?.saveLocally) {
        await db.saveQuestionSet({ ...questionSet.document, _rev: undefined })
        changed = true
    }
    if (questionSet?.store) await storage.saveQuestionSet(questionSet.document)

    // ── Packing lists and deletions ──────────────────────────────────────────
    const localDeletions = await db.getDeletedPackingLists()
    const storedDeletions = stored.deletions ?? emptyDeletedPackingLists()
    let deletions = pruneDeletions(mergeDeletedPackingLists(localDeletions, storedDeletions))

    // A cached copy of somebody else's list belongs to their Pod.
    const localLists = (await db.getAllPackingLists()).filter(list => !list.sharedFromPodUrl)
    const localById = new Map(localLists.map(list => [list.id, list]))
    const storedById = new Map(stored.packingLists.map(list => [list.id, list]))
    const removals: string[] = []

    for (const id of new Set([...localById.keys(), ...storedById.keys()])) {
        const local = localById.get(id) ?? null
        const storedList = storedById.get(id) ?? null
        const copies = [local, storedList].filter(list => list !== null)

        const deletedAt = deletionsById(deletions).get(id)
        if (deletedAt !== undefined) {
            if (!copies.some(list => isNewerThanDeletion(list, deletedAt))) {
                if (local) {
                    await db.deletePackingList(id, { recordDeletion: false })
                    changed = true
                }
                if (storedList) removals.push(id)
                continue
            }
            // Edited after it was deleted, so the edit wins.
            deletions = withoutDeletion(deletions, id)
        }

        if (stored.unreadListIds.includes(id)) continue
        const list = resolve(local, storedList, mergePackingLists)!
        if (list.saveLocally) {
            await db.savePackingList({ ...list.document, _rev: undefined })
            changed = true
        }
        if (list.store) await storage.savePackingList(list.document)
    }

    // The record goes first: a device that sees a list disappear without it
    // would put the list back.
    if (!registriesEqual(deletions, storedDeletions)) await storage.saveDeletions(deletions)
    if (!registriesEqual(deletions, localDeletions)) await db.saveDeletedPackingLists(deletions)
    for (const id of removals) await storage.removePackingList(id)

    return changed
}
