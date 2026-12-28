import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import React from 'react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../components/SolidPodContext', () => ({ useSolidPod: vi.fn() }))
vi.mock('../services/storage', () => ({
    useStorage: vi.fn(() => ({ connected: false, synced: false, checking: false, needsReconnect: false })),
    canUseStorage: vi.fn(() => true),
    loadStorage: vi.fn(),
}))

import { useSolidPod } from '../components/SolidPodContext'
import { canUseStorage, loadStorage } from '../services/storage'
import { StoragePage } from './storage'

const attach = vi.fn()
const destroy = vi.fn()
const pod = (value: object) => vi.mocked(useSolidPod).mockReturnValue({ isLoggedIn: false, isReconnecting: false, login: vi.fn(), ...value } as never)
const renderPage = () => render(<MemoryRouter><StoragePage /></MemoryRouter>)

describe('StoragePage', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        vi.mocked(canUseStorage).mockReturnValue(true)
        vi.mocked(loadStorage).mockResolvedValue({ createWidget: () => ({ attach, destroy }) } as never)
        pod({})
    })
    afterEach(cleanup)

    it('shows the widget, and takes it away with the page', async () => {
        const { unmount } = renderPage()
        await waitFor(() => expect(attach).toHaveBeenCalledWith(screen.getByTestId('storage-widget')))
        expect(screen.getByRole('button', { name: 'Sign in with a Solid Pod' })).toBeTruthy()
        unmount()
        expect(destroy).toHaveBeenCalledOnce()
    })

    it.each([{ isLoggedIn: true }, { isReconnecting: true }])('offers no second storage next to a Pod (%o)', value => {
        pod(value)
        renderPage()
        expect(screen.getByText(/log out of your Pod first/)).toBeTruthy()
        expect(loadStorage).not.toHaveBeenCalled()
    })

    it('says so in the native app, where a storage cannot be connected', () => {
        vi.mocked(canUseStorage).mockReturnValue(false)
        renderPage()
        expect(screen.getByText(/not in the installed app/)).toBeTruthy()
        expect(loadStorage).not.toHaveBeenCalled()
    })
})
