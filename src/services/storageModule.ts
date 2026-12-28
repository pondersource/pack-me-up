import type { RSModule } from 'remotestoragejs/release/types/remotestorage'
import type { PackingListQuestionSet } from '../edit-questions/types'
import type { PackingList } from '../create-packing-list/types'
import type { DeletedPackingLists } from './rdfSerialization'

/** What a storage holds for this app. */
export interface StoredData {
    questionSet: PackingListQuestionSet | null
    packingLists: PackingList[]
    /** Lists that are in the storage but could not be read (yet). */
    unreadListIds: string[]
    deletions: DeletedPackingLists | null
}

export interface PackMeUpStore {
    /** Everything in the storage, from rs.js's copy in this browser. */
    readAll: () => Promise<StoredData>
    saveQuestionSet: (questionSet: PackingListQuestionSet) => Promise<unknown>
    savePackingList: (list: PackingList) => Promise<unknown>
    removePackingList: (id: string) => Promise<unknown>
    saveDeletions: (deletions: DeletedPackingLists) => Promise<unknown>
    /** Calls back when another device, or another tab, changed something. */
    onChange: (handler: () => void) => () => void
}

export const MODULE_NAME = 'pack-me-up'

const QUESTION_SET = 'question-set'
const LISTS = 'packing-lists/'
const DELETIONS = 'deleted-packing-lists'

/**
 * A document as plain JSON, without the fields that belong to PouchDB or to
 * rs.js. An omit-list, so a new field of a document is stored by default — see
 * `toDocumentData` in database.ts.
 */
function plain<T extends object>(document: T): T {
    const copy = JSON.parse(JSON.stringify(document))
    for (const key of ['_id', '_rev', '@context']) delete copy[key]
    return copy
}

/** A document that is listed but not fetched yet comes back as its folder entry, or as nothing. */
function has<T extends object>(value: unknown, field: keyof T): value is T {
    return typeof value === 'object' && value !== null && Array.isArray((value as Record<string, unknown>)[field as string])
}

/**
 * The rs.js data module: one JSON document each for the question set, every
 * packing list and the record of deleted lists. What Solid sharing needs is not
 * here, because only a Pod has sharing.
 */
export const packMeUpModule: RSModule = {
    name: MODULE_NAME,
    builder(client) {
        client.declareType('question-set', {
            type: 'object',
            properties: { questions: { type: 'array' }, people: { type: 'array' }, alwaysNeededItems: { type: 'array' } },
            required: ['questions', 'people'],
        })
        client.declareType('packing-list', {
            type: 'object',
            properties: { id: { type: 'string' }, name: { type: 'string' }, createdAt: { type: 'string' }, items: { type: 'array' } },
            required: ['id', 'name', 'createdAt', 'items'],
        })
        client.declareType('deleted-packing-lists', {
            type: 'object',
            properties: { deletions: { type: 'array' }, lastModified: { type: 'string' } },
            required: ['deletions', 'lastModified'],
        })

        const read = async <T extends object>(folder: Record<string, unknown>, name: string, field: keyof T): Promise<T | null> => {
            if (!(name in folder)) return null
            const value = folder[name]
            // Taking it for missing would overwrite it.
            if (!has<T>(value, field)) throw new Error(`Could not read ${name} from the storage`)
            return plain(value)
        }

        const store: PackMeUpStore = {
            async readAll() {
                const root = (await client.getAll('', false) ?? {}) as Record<string, unknown>
                const lists = (await client.getAll(LISTS, false) ?? {}) as Record<string, unknown>
                const packingLists: PackingList[] = []
                const unreadListIds: string[] = []
                for (const [id, value] of Object.entries(lists)) {
                    if (has<PackingList>(value, 'items')) packingLists.push({ ...plain(value), id })
                    else unreadListIds.push(id)
                }
                return {
                    questionSet: await read<PackingListQuestionSet>(root, QUESTION_SET, 'questions'),
                    packingLists,
                    unreadListIds,
                    deletions: await read<DeletedPackingLists>(root, DELETIONS, 'deletions'),
                }
            },
            saveQuestionSet: questionSet => client.storeObject('question-set', QUESTION_SET, plain(questionSet)),
            savePackingList: list => client.storeObject('packing-list', LISTS + list.id, plain(list)),
            removePackingList: id => client.remove(LISTS + id),
            saveDeletions: deletions => client.storeObject('deleted-packing-lists', DELETIONS, plain(deletions)),
            onChange(handler) {
                const listener = (event: unknown) => { if ((event as { origin: string }).origin !== 'window') handler() }
                client.on('change', listener)
                return () => client.removeEventListener('change', listener)
            },
        }
        return { exports: store }
    },
}
