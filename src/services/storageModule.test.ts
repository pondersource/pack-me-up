import { describe, it, expect, vi } from 'vitest'
import { packMeUpModule, type PackMeUpStore } from './storageModule'
import { fullyPopulatedPackingList, fullyPopulatedQuestionSet, withoutLocalOnlyFields } from '../test-utils/fullyPopulatedFixtures'

/** Stands in for the rs.js client: a folder tree of JSON documents. */
function fakeClient() {
    const files = new Map<string, unknown>()
    const client = {
        declareType: vi.fn(),
        storeObject: vi.fn(async (type: string, path: string, object: object) => {
            files.set(path, { ...object, '@context': `http://remotestorage.io/spec/modules/pack-me-up/${type}` })
        }),
        remove: vi.fn(async (path: string) => { files.delete(path) }),
        getAll: vi.fn(async (folder: string) => {
            const entries: Record<string, unknown> = {}
            for (const [path, value] of files) {
                if (!path.startsWith(folder)) continue
                const [name, rest] = path.slice(folder.length).split('/')
                entries[rest === undefined ? name : `${name}/`] = rest === undefined ? value : {}
            }
            return entries
        }),
        on: vi.fn(),
        removeEventListener: vi.fn(),
    }
    const { exports } = packMeUpModule.builder(client as never, {} as never)
    return { files, client, store: exports as unknown as PackMeUpStore }
}

describe('the storage module', () => {
    it('reads an empty storage', async () => {
        expect(await fakeClient().store.readAll()).toEqual({ questionSet: null, packingLists: [], unreadListIds: [], deletions: null })
    })

    it('keeps every field of the documents', async () => {
        const { store } = fakeClient()
        const list = withoutLocalOnlyFields(fullyPopulatedPackingList)
        const deletions = { deletions: [{ listId: 'x', deletedAt: '2026-01-01T00:00:00.000Z' }], lastModified: '2026-01-01T00:00:00.000Z' }
        await store.saveQuestionSet(fullyPopulatedQuestionSet)
        await store.savePackingList(list)
        await store.saveDeletions(deletions)

        const { _id, _rev, ...questionSet } = fullyPopulatedQuestionSet
        void _id
        void _rev
        expect(await store.readAll()).toEqual({ questionSet, packingLists: [list], unreadListIds: [], deletions })
    })

    it('stores one document per list, without the PouchDB revision', async () => {
        const { store, files } = fakeClient()
        await store.savePackingList({ id: 'a', _rev: '1-x', name: 'A', createdAt: '2026-01-01', items: [] })
        expect([...files.keys()]).toEqual(['packing-lists/a'])
        expect(files.get('packing-lists/a')).not.toHaveProperty('_rev')
        await store.removePackingList('a')
        expect(files.size).toBe(0)
    })

    it('says which lists it could not read, rather than leaving them out', async () => {
        const { store, files } = fakeClient()
        files.set('packing-lists/a', { ETag: '123' })
        expect((await store.readAll()).unreadListIds).toEqual(['a'])
    })

    it('fails when the question set is there but cannot be read, so that it is not overwritten', async () => {
        const { store, files } = fakeClient()
        files.set('question-set', { ETag: '123' })
        await expect(store.readAll()).rejects.toThrow(/question-set/)
    })

    it('does not report its own writes as changes', () => {
        const { store, client } = fakeClient()
        const handler = vi.fn()
        store.onChange(handler)
        const listener = client.on.mock.calls[0][1] as (event: { origin: string }) => void
        listener({ origin: 'window' })
        expect(handler).not.toHaveBeenCalled()
        listener({ origin: 'remote' })
        expect(handler).toHaveBeenCalledOnce()
    })
})
