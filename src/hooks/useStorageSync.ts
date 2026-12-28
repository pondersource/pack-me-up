import { useEffect, useState } from 'react'
import type { PackingAppDatabase } from '../services/database'
import { loadStorage, useStorage } from '../services/storage'
import { syncWithStorage } from '../services/storageSync'
import { reportError } from '../errorReporting'

/** Saves often come in small groups; one sync covers them. */
const SYNC_DELAY_MS = 300

/**
 * Keeps the open database and the connected storage the same: once after the
 * storage has been read, and again when either side changes.
 *
 * `version` goes up when the storage brought something new, and `inProgress`
 * is true while the first sync could still do that — the same signals that the
 * login sync of a Pod gives to the pages.
 */
export function useStorageSync(db: PackingAppDatabase | null, enabled: boolean): { version: number, inProgress: boolean } {
    const { connected, synced, checking } = useStorage()
    const [version, setVersion] = useState(0)
    const [firstSyncDone, setFirstSyncDone] = useState(false)

    // A storage connected on an earlier visit.
    useEffect(() => {
        if (enabled && connected) loadStorage().catch(err => reportError(err, 'Could not load the storage'))
    }, [enabled, connected])

    useEffect(() => {
        if (!enabled || !db || !synced) return
        let stopped = false
        let running = false
        let again = false
        let timer: ReturnType<typeof setTimeout> | undefined
        const cleanups: (() => void)[] = []

        loadStorage().then(({ store }) => {
            if (stopped) return
            const sync = async () => {
                if (running) {
                    again = true
                    return
                }
                running = true
                try {
                    const changed = await syncWithStorage(db, store)
                    if (changed && !stopped) setVersion(v => v + 1)
                } catch (err) {
                    if (!stopped) reportError(err, 'Could not sync with the storage')
                } finally {
                    running = false
                    if (!stopped) setFirstSyncDone(true)
                    if (again && !stopped) {
                        again = false
                        void sync()
                    }
                }
            }
            const schedule = () => {
                clearTimeout(timer)
                timer = setTimeout(() => { void sync() }, SYNC_DELAY_MS)
            }
            cleanups.push(db.onChange(schedule), store.onChange(schedule))
            void sync()
        }).catch(() => { /* reported above */ })

        return () => {
            stopped = true
            clearTimeout(timer)
            cleanups.forEach(cleanup => cleanup())
            setFirstSyncDone(false)
        }
    }, [db, enabled, synced])

    return { version, inProgress: enabled && connected && (checking || (synced && !firstSyncDone)) }
}
