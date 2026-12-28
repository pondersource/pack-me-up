import { useSyncExternalStore } from 'react'
import { Capacitor } from '@capacitor/core'

/**
 * The storage a person connects with the remoteStorage widget, as an
 * alternative to a Solid Pod. This file is the part that is always loaded: it
 * knows whether a storage is connected, and loads rs.js only when one is, or
 * when somebody opens the page to connect one.
 */

const CONNECTED_KEY = 'pmu-storage-connected'

export interface StorageState {
    connected: boolean
    /** The storage has been read completely since the app started. */
    synced: boolean
    /** Connected, and the first attempt to read the storage has not ended yet. */
    checking: boolean
    /** The storage no longer accepts this app; the widget offers to reconnect. */
    needsReconnect: boolean
}

function rememberedConnection(): boolean {
    try {
        return localStorage.getItem(CONNECTED_KEY) === 'true'
    } catch {
        return false
    }
}

const NOT_CONNECTED: StorageState = { connected: false, synced: false, checking: false, needsReconnect: false }

let state: StorageState = rememberedConnection() ? { ...NOT_CONNECTED, connected: true, checking: true } : NOT_CONNECTED
const listeners = new Set<() => void>()

function update(change: Partial<StorageState>): void {
    const next = { ...state, ...change }
    if ((Object.keys(next) as (keyof StorageState)[]).every(key => next[key] === state[key])) return
    state = next
    listeners.forEach(listener => listener())
}

function subscribe(listener: () => void): () => void {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
}

export function useStorage(): StorageState {
    return useSyncExternalStore(subscribe, () => state)
}

/** The native app cannot come back from the login page of a storage. */
export const canUseStorage = () => !Capacitor.isNativePlatform()

type StorageChunk = typeof import('./remoteStorage')
let chunk: Promise<StorageChunk> | undefined

export function loadStorage(): Promise<StorageChunk> {
    chunk ??= import('./remoteStorage').then(loaded => {
        const { remoteStorage } = loaded
        remoteStorage.on('connected', () => {
            try { localStorage.setItem(CONNECTED_KEY, 'true') } catch { /* rs.js cannot remember it either */ }
            update({ connected: true, checking: !state.synced, needsReconnect: false })
        })
        remoteStorage.on('disconnected', () => {
            try { localStorage.removeItem(CONNECTED_KEY) } catch { /* nothing was stored */ }
            update(NOT_CONNECTED)
        })
        remoteStorage.on('not-connected', () => update(NOT_CONNECTED))
        remoteStorage.on('sync-done', event => {
            if (!state.connected) return
            update((event as { completed: boolean }).completed ? { synced: true, checking: false, needsReconnect: false } : { checking: false })
        })
        remoteStorage.on('network-offline', () => update({ checking: false }))
        remoteStorage.on('error', error => {
            console.error('Storage error:', error)
            update({ checking: false, ...((error as Error | undefined)?.name === 'Unauthorized' && state.connected ? { needsReconnect: true } : {}) })
        })
        return loaded
    }).catch((error: unknown) => {
        chunk = undefined
        update({ checking: false })
        throw error
    })
    return chunk
}

/**
 * Disconnects the storage. What is in it stays there, and this browser keeps
 * its own copy in PouchDB.
 */
export async function disconnectStorage(): Promise<void> {
    if (!state.connected) return
    const { remoteStorage } = await loadStorage()
    await new Promise<void>(resolve => {
        remoteStorage.on('disconnected', () => resolve())
        remoteStorage.disconnect()
    })
}

/**
 * Whether this window is the popup in which somebody logs in to OneDrive. The
 * window that opened it reads the answer from its address and closes it.
 */
export function isStoragePopup(win: Window = window): boolean {
    try {
        return Boolean(win.opener) &&
            win.sessionStorage.getItem('remotestorage:onedrive-popup') !== null &&
            /[?#&](code|error)=/.test(win.location.href)
    } catch {
        return false
    }
}

/**
 * Whether this page load is the way back from a storage's login page.
 *
 * A Pod login also comes back with `?code=…&state=…`. Only a login that rs.js
 * started has its `state` in sessionStorage.
 */
export function isStorageReturn(win: Window = window): boolean {
    if (/^#(access_token|error|remotestorage)=|&access_token=/.test(win.location.hash)) return true
    try {
        const loginState = new URLSearchParams(win.location.search).get('state')
        return loginState !== null && loginState === win.sessionStorage.getItem('remotestorage:state')
    } catch {
        return false
    }
}

/**
 * Lets rs.js take its login out of the address, before the router and the Pod
 * login look at it. Does nothing on an ordinary page load.
 */
export async function finishStorageLogin(win: Window = window): Promise<void> {
    if (!isStorageReturn(win)) return
    try {
        const { remoteStorage } = await loadStorage()
        await Promise.race([
            new Promise<void>(resolve => remoteStorage.on('features-loaded', () => resolve())),
            // When the person refused access, rs.js reports that instead.
            new Promise<void>(resolve => remoteStorage.on('error', () => resolve())),
            new Promise<void>(resolve => setTimeout(resolve, 3000)),
        ])
    } catch (error) {
        console.error('Could not finish connecting the storage:', error)
    }
    const url = new URL(win.location.href)
    for (const name of ['code', 'state', 'error', 'error_description', 'scope', 'iss']) url.searchParams.delete(name)
    // rs.js does not always remember the page the person came from.
    if (!url.hash.startsWith('#/')) url.hash = '#/storage'
    win.history.replaceState(null, '', url.href)
}
