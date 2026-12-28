import { useEffect, useRef } from 'react'
import { useDatabase } from '../components/DatabaseContext'
import { useStorage } from '../services/storage'

/** `useSyncCoordinator` ignores what arrives within two seconds after a save. */
const SECOND_READ_MS = 3000

/**
 * For a page that keeps its document on screen: hands it the version that a
 * storage sync just wrote to the database, the way the Pod poll does.
 */
export function useStorageUpdates<T>(read: () => Promise<T>, onUpdate: (data: T) => unknown, enabled: boolean): void {
    const { connected } = useStorage()
    const { loginSyncVersion } = useDatabase()
    const readRef = useRef(read)
    readRef.current = read
    const onUpdateRef = useRef(onUpdate)
    onUpdateRef.current = onUpdate
    const seenVersionRef = useRef(loginSyncVersion)

    useEffect(() => {
        if (seenVersionRef.current === loginSyncVersion) return
        seenVersionRef.current = loginSyncVersion
        if (!enabled || !connected) return
        const refresh = () => {
            readRef.current()
                .then(data => onUpdateRef.current(data))
                .catch(() => { /* not in the database */ })
        }
        refresh()
        const timer = setTimeout(refresh, SECOND_READ_MS)
        return () => clearTimeout(timer)
    }, [enabled, connected, loginSyncVersion])
}
