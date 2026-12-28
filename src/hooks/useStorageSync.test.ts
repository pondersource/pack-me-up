import { describe, it, expect, beforeEach, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'

vi.mock('../services/storage', () => ({ useStorage: vi.fn(), loadStorage: vi.fn() }))
vi.mock('../services/storageSync', () => ({ syncWithStorage: vi.fn() }))
vi.mock('../errorReporting', () => ({ reportError: vi.fn() }))

import { loadStorage, useStorage, type StorageState } from '../services/storage'
import { syncWithStorage } from '../services/storageSync'
import type { PackingAppDatabase } from '../services/database'
import { useStorageSync } from './useStorageSync'

const mockSync = vi.mocked(syncWithStorage)
let state: StorageState

function changes() {
    const listeners = new Set<() => void>()
    return {
        onChange: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } },
        emit: () => listeners.forEach(listener => listener()),
        listeners,
    }
}

describe('useStorageSync', () => {
    const db = changes()
    const store = changes()

    beforeEach(() => {
        vi.clearAllMocks()
        state = { connected: true, synced: false, checking: true, needsReconnect: false }
        vi.mocked(useStorage).mockImplementation(() => state)
        vi.mocked(loadStorage).mockResolvedValue({ store } as never)
        mockSync.mockResolvedValue(false)
    })

    const render = (enabled = true) => renderHook(
        ({ on }) => useStorageSync(db as unknown as PackingAppDatabase, on),
        { initialProps: { on: enabled } },
    )

    it('loads nothing when no storage is connected', () => {
        state = { ...state, connected: false, checking: false }
        const { result } = render()
        expect(loadStorage).not.toHaveBeenCalled()
        expect(result.current).toEqual({ version: 0, inProgress: false })
    })

    it('waits until the storage has been read, then syncs and tells the pages', async () => {
        const { result, rerender } = render()
        expect(result.current.inProgress).toBe(true)
        expect(mockSync).not.toHaveBeenCalled()

        mockSync.mockResolvedValueOnce(true)
        state = { ...state, synced: true, checking: false }
        rerender({ on: true })
        await waitFor(() => expect(result.current).toEqual({ version: 1, inProgress: false }))
    })

    it('syncs again after a change on either side, once for a group of changes', async () => {
        state = { ...state, synced: true, checking: false }
        const { result } = render()
        await waitFor(() => expect(result.current.inProgress).toBe(false))
        act(() => { db.emit(); store.emit(); db.emit() })
        await waitFor(() => expect(mockSync).toHaveBeenCalledTimes(2))
        expect(result.current.version).toBe(0)
    })

    it('stops when a Pod takes over', async () => {
        state = { ...state, synced: true, checking: false }
        const { rerender } = render()
        await waitFor(() => expect(db.listeners.size).toBe(1))
        rerender({ on: false })
        expect(db.listeners.size).toBe(0)
        expect(store.listeners.size).toBe(0)
    })
})
