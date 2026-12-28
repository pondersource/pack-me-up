import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import PouchDB from 'pouchdb'
import PouchDBMemoryAdapter from 'pouchdb-adapter-memory'
import { PackingAppDatabase } from './database'
import { syncWithStorage } from './storageSync'
import type { PackMeUpStore, StoredData } from './storageModule'
import type { PackingList, PackingListItem } from '../create-packing-list/types'
import type { PackingListQuestionSet, Question } from '../edit-questions/types'

PouchDB.plugin(PouchDBMemoryAdapter)

const at = (day: number) => `2026-03-${String(day).padStart(2, '0')}T00:00:00.000Z`

const item = (id: string, extra: Partial<PackingListItem> = {}): PackingListItem =>
    ({ id, itemText: id, personId: '', personName: '', questionId: '', optionId: '', packed: false, ...extra })

const list = (id: string, day: number, extra: Partial<PackingList> = {}): PackingList =>
    ({ id, name: id, createdAt: at(1), lastModified: at(day), items: [item('i1')], ...extra })

const questionSet = (day: number, questions: string[]): PackingListQuestionSet => ({
    _id: '1',
    lastModified: at(day),
    people: [],
    alwaysNeededItems: [],
    questions: questions.map((id, order) => ({ id, order, text: id, type: 'saved', options: [], lastModified: at(day) }) as unknown as Question),
})

function fakeStorage() {
    const data: StoredData = { questionSet: null, packingLists: [], unreadListIds: [], deletions: null }
    const writes: string[] = []
    const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value))
    const storage: PackMeUpStore = {
        readAll: async () => copy(data),
        saveQuestionSet: async set => { writes.push('question-set'); data.questionSet = copy(set) },
        savePackingList: async saved => {
            writes.push(saved.id)
            data.packingLists = [...data.packingLists.filter(l => l.id !== saved.id), copy(saved)]
        },
        removePackingList: async id => { writes.push(`-${id}`); data.packingLists = data.packingLists.filter(l => l.id !== id) },
        saveDeletions: async deletions => { writes.push('deletions'); data.deletions = copy(deletions) },
        onChange: () => () => {},
    }
    return { data, writes, storage }
}

let databases: string[] = []
function newDatabase() {
    const name = `storage-sync-${Math.random().toString(36).slice(2)}`
    databases.push(name)
    return PackingAppDatabase.getInstance(name)
}
const names = async (db: PackingAppDatabase) => (await db.getAllPackingLists()).map(l => l.id).sort()

describe('syncWithStorage', () => {
    beforeEach(() => { vi.spyOn(console, 'log').mockImplementation(() => {}) })
    afterEach(async () => {
        vi.restoreAllMocks()
        for (const name of databases) {
            // @ts-expect-error - private, only to clean up
            await PackingAppDatabase.getInstance(name).db.destroy()
        }
        PackingAppDatabase.forgetAllInstances()
        databases = []
    })

    it('brings together what both sides had, and then writes nothing more', async () => {
        const db = newDatabase()
        const { data, writes, storage } = fakeStorage()
        await db.savePackingList(list('local', 2))
        data.packingLists = [list('stored', 2)]
        data.questionSet = questionSet(2, ['q1'])

        expect(await syncWithStorage(db, storage)).toBe(true)
        expect(await names(db)).toEqual(['local', 'stored'])
        expect(data.packingLists.map(l => l.id).sort()).toEqual(['local', 'stored'])
        expect((await db.getQuestionSet()).questions).toHaveLength(1)

        writes.length = 0
        expect(await syncWithStorage(db, storage)).toBe(false)
        expect(writes).toEqual([])
    })

    it('stores a newer local copy, and takes over a newer stored one', async () => {
        const db = newDatabase()
        const { data, storage } = fakeStorage()
        await db.savePackingList(list('a', 5, { name: 'local name' }))
        await db.savePackingList(list('b', 2, { name: 'old name' }))
        data.packingLists = [list('a', 2, { name: 'old name' }), list('b', 5, { name: 'stored name' })]

        await syncWithStorage(db, storage)
        expect(data.packingLists.find(l => l.id === 'a')?.name).toBe('local name')
        expect((await db.getPackingList('b')).name).toBe('stored name')
        expect((await db.getPackingList('b')).lastModified).toBe(at(5))
    })

    it('keeps the edits of both sides to one list, as a newer version', async () => {
        const db = newDatabase()
        const { data, storage } = fakeStorage()
        await db.savePackingList(list('a', 5, { items: [item('i1', { packed: true, lastModified: at(5) }), item('i2', { lastModified: at(1) })] }))
        data.packingLists = [list('a', 4, { items: [item('i1', { lastModified: at(1) }), item('i2', { packed: true, lastModified: at(4) })] })]

        await syncWithStorage(db, storage)
        const local = await db.getPackingList('a')
        expect(local.items.every(i => i.packed)).toBe(true)
        expect(data.packingLists[0].items.every(i => i.packed)).toBe(true)
        expect(local.lastModified! > at(5)).toBe(true)
        expect(data.packingLists[0].lastModified).toBe(local.lastModified)
    })

    it('settles when two devices hold the same items in another order', async () => {
        const one = newDatabase()
        const two = newDatabase()
        const { writes, storage } = fakeStorage()
        await one.savePackingList(list('a', 2, { items: [item('i1'), item('i2')] }))
        await two.savePackingList(list('a', 2, { items: [item('i2'), item('i1')] }))
        for (const db of [one, two, one, two]) await syncWithStorage(db, storage)
        writes.length = 0
        for (const db of [one, two]) expect(await syncWithStorage(db, storage)).toBe(false)
        expect(writes).toEqual([])
    })

    it('merges two question sets with the rules of the app', async () => {
        const db = newDatabase()
        const { data, storage } = fakeStorage()
        await db.saveQuestionSet(questionSet(2, ['q1', 'q2']))
        data.questionSet = questionSet(3, ['q1', 'q3'])
        await syncWithStorage(db, storage)
        expect((await db.getQuestionSet()).questions.map(q => q.id).sort()).toEqual(['q1', 'q2', 'q3'])
        expect(data.questionSet?.questions).toHaveLength(3)
    })

    it('removes a list that was deleted here from the storage, and from a device that still had it', async () => {
        const one = newDatabase()
        const two = newDatabase()
        const { data, storage } = fakeStorage()
        await one.savePackingList(list('a', 2))
        await syncWithStorage(one, storage)
        await syncWithStorage(two, storage)

        await one.deletePackingList('a')
        await syncWithStorage(one, storage)
        expect(data.packingLists).toEqual([])
        expect(await syncWithStorage(two, storage)).toBe(true)
        expect(await names(two)).toEqual([])
        await syncWithStorage(one, storage)
        expect(data.packingLists).toEqual([])
    })

    it('writes the record of a deletion before it removes the list', async () => {
        const db = newDatabase()
        const { data, writes, storage } = fakeStorage()
        data.packingLists = [list('a', 2)]
        await db.recordPackingListDeletion('a')
        await syncWithStorage(db, storage)
        expect(writes).toEqual(['deletions', '-a'])
    })

    it('keeps a list that was edited after it was deleted elsewhere', async () => {
        const db = newDatabase()
        const { data, storage } = fakeStorage()
        const today = new Date()
        const before = new Date(today.getTime() - 60_000).toISOString()
        await db.savePackingList({ ...list('a', 2), lastModified: today.toISOString() })
        data.deletions = { deletions: [{ listId: 'a', deletedAt: before }], lastModified: before }
        await syncWithStorage(db, storage)
        expect(data.packingLists).toHaveLength(1)
        expect(data.deletions?.deletions).toEqual([])
        expect(await names(db)).toEqual(['a'])
    })

    it('puts back a list that disappeared from the storage without a record', async () => {
        const db = newDatabase()
        const { data, storage } = fakeStorage()
        await db.savePackingList(list('a', 2))
        await syncWithStorage(db, storage)
        data.packingLists = []
        await syncWithStorage(db, storage)
        expect(data.packingLists).toHaveLength(1)
    })

    it('leaves a list alone that the storage could not read', async () => {
        const db = newDatabase()
        const { data, writes, storage } = fakeStorage()
        await db.savePackingList(list('a', 2))
        data.unreadListIds = ['a']
        await syncWithStorage(db, storage)
        expect(writes).toEqual([])
        expect(await names(db)).toEqual(['a'])
    })

    it("does not store a copy of somebody else's shared list", async () => {
        const db = newDatabase()
        const { data, storage } = fakeStorage()
        await db.savePackingList(list('theirs', 2, { sharedFromPodUrl: 'https://bob.example/' }))
        await syncWithStorage(db, storage)
        expect(data.packingLists).toEqual([])
        expect(await names(db)).toEqual(['theirs'])
    })

    it('tells who listens about saves and removals in the database', async () => {
        const db = newDatabase()
        const callback = vi.fn()
        const stop = db.onChange(callback)
        await db.savePackingList(list('a', 2))
        await vi.waitFor(() => expect(callback).toHaveBeenCalled())
        stop()
        callback.mockClear()
        await db.savePackingList(list('b', 2))
        await new Promise(resolve => setTimeout(resolve, 50))
        expect(callback).not.toHaveBeenCalled()
    })
})
