import { describe, it, expect, beforeEach, vi } from 'vitest'

type Handler = (event?: unknown) => void
const handlers: Record<string, Handler[]> = {}
const emit = (name: string, event?: unknown) => (handlers[name] ?? []).slice().forEach(handler => handler(event))
const remoteStorage = {
    on: (name: string, handler: Handler) => { (handlers[name] ??= []).push(handler) },
    disconnect: vi.fn(() => emit('disconnected')),
}
vi.mock('./remoteStorage', () => ({ remoteStorage, store: {}, createWidget: vi.fn() }))

function fakeWindow(href: string, session: Record<string, string> = {}, opener: unknown = null) {
    const url = new URL(href)
    const win = {
        location: { href, hash: url.hash, search: url.search },
        opener,
        sessionStorage: { getItem: (key: string) => session[key] ?? null },
        history: { replaceState: vi.fn((_: unknown, __: string, to: string) => { win.location.href = to }) },
    }
    return win as unknown as Window & typeof win
}

async function freshStorage() {
    vi.resetModules()
    return import('./storage')
}

describe('storage', () => {
    beforeEach(() => {
        localStorage.clear()
        for (const name of Object.keys(handlers)) delete handlers[name]
        remoteStorage.disconnect.mockClear()
    })

    describe('isStorageReturn', () => {
        it.each([
            ['an ordinary visit', 'https://app.example/#/view-lists', false],
            ['a share link', 'https://app.example/#/view-lists/1?pod=https%3A%2F%2Fa.example&state=x', false],
            ['the login of a Pod', 'https://app.example/?code=abc&state=pod-state&iss=https%3A%2F%2Fidp.example', false],
            ['a storage that answers with a token', 'https://app.example/#access_token=abc&state=', true],
            ['a storage that refused access', 'https://app.example/#error=access_denied', true],
            ['a storage that answers with a code', 'https://app.example/?code=abc&state=rs-state', true],
        ])('recognises %s', async (_, href, expected) => {
            const { isStorageReturn } = await freshStorage()
            expect(isStorageReturn(fakeWindow(href, { 'remotestorage:state': 'rs-state' }))).toBe(expected)
        })
    })

    it('recognises the login popup of OneDrive only while one is open', async () => {
        const { isStoragePopup } = await freshStorage()
        const session = { 'remotestorage:onedrive-popup': '{}' }
        expect(isStoragePopup(fakeWindow('https://app.example/#code=abc', session, {}))).toBe(true)
        expect(isStoragePopup(fakeWindow('https://app.example/#code=abc', session))).toBe(false)
        expect(isStoragePopup(fakeWindow('https://app.example/#/home', session, {}))).toBe(false)
        expect(isStoragePopup(fakeWindow('https://app.example/#code=abc', {}, {}))).toBe(false)
    })

    it('leaves the address of the login of a Pod alone', async () => {
        const { finishStorageLogin } = await freshStorage()
        const win = fakeWindow('https://app.example/?code=abc&state=pod-state')
        await finishStorageLogin(win)
        expect(win.history.replaceState).not.toHaveBeenCalled()
        expect(handlers).toEqual({})
    })

    it('takes its own login out of the address once rs.js has read it', async () => {
        const { finishStorageLogin } = await freshStorage()
        const win = fakeWindow('https://app.example/?code=abc&state=rs-state', { 'remotestorage:state': 'rs-state' })
        const finished = finishStorageLogin(win)
        await vi.waitFor(() => expect(handlers['features-loaded']).toBeDefined())
        expect(win.history.replaceState).not.toHaveBeenCalled()
        emit('features-loaded')
        await finished
        expect(win.location.href).toBe('https://app.example/#/storage')
    })

    it('remembers the connection until it is ended', async () => {
        const { loadStorage, disconnectStorage } = await freshStorage()
        await loadStorage()
        await disconnectStorage()
        expect(remoteStorage.disconnect).not.toHaveBeenCalled()

        emit('connected')
        expect(localStorage.getItem('pmu-storage-connected')).toBe('true')
        await disconnectStorage()
        expect(remoteStorage.disconnect).toHaveBeenCalledOnce()
        expect(localStorage.getItem('pmu-storage-connected')).toBeNull()
    })
})
