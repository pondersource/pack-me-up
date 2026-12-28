import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useSolidPod } from '../components/SolidPodContext'
import { SolidProviderSelector } from '../components/SolidProviderSelector'
import { canUseStorage, loadStorage, useStorage } from '../services/storage'

const linkStyles = 'font-semibold text-primary-700 dark:text-primary-300 underline hover:text-primary-900 dark:hover:text-primary-200'

/** The remoteStorage widget, which chooses, connects and disconnects a storage. */
function StorageWidget() {
    const containerRef = useRef<HTMLDivElement>(null)
    const [failed, setFailed] = useState(false)

    useEffect(() => {
        let removed = false
        let widget: { destroy: () => void } | undefined
        loadStorage()
            .then(({ createWidget }) => {
                if (removed || !containerRef.current) return
                const created = createWidget()
                created.attach(containerRef.current)
                widget = created
            })
            .catch(() => { if (!removed) setFailed(true) })
        return () => {
            removed = true
            widget?.destroy()
        }
    }, [])

    return (
        <>
            {failed && (
                <p role="alert" className="text-red-700 dark:text-red-300">
                    This part of the app could not be loaded. Check your connection and reload the page.
                </p>
            )}
            {/* The widget would cover the whole page of a phone, menu included, and
                cut off a long list of storages. Here it is a part of the page.
                Its export only knows data that is in rs.js, and this app keeps its
                data in PouchDB, so that button is hidden. */}
            <div
                ref={containerRef}
                data-testid="storage-widget"
                className="flex text-gray-900 [&_.rs-widget]:relative! [&_.rs-box-choose.rs-selected]:max-h-none! [&_.rs-export-guest]:hidden!"
            />
        </>
    )
}

/**
 * Where somebody connects a storage that is not a Solid Pod. A Pod signs in
 * through the app's own login, because sharing depends on it. Only one of the
 * two is in use at a time.
 */
export function StoragePage() {
    const { isLoggedIn, isReconnecting, login } = useSolidPod()
    const { connected, needsReconnect } = useStorage()
    const [isProviderSelectorOpen, setIsProviderSelectorOpen] = useState(false)
    const usesPod = isLoggedIn || isReconnecting

    return (
        <div className="max-w-3xl mx-auto bg-white/60 dark:bg-gray-900/60 rounded-2xl shadow-soft p-6 md:p-10 space-y-6">
            <h1 className="text-3xl font-bold text-primary-900 dark:text-primary-200">Storage</h1>

            <section className="space-y-3">
                <h2 className="text-xl font-bold text-primary-900 dark:text-primary-200">Sync your own lists</h2>
                <p className="text-gray-700 dark:text-gray-300">
                    Connect a storage you already have, such as remoteStorage, Nextcloud, Dropbox, Google
                    Drive or OneDrive. Your questions and packing lists are then the same in every browser
                    where you connect it. Sharing lists with other people needs a Solid Pod.
                </p>
                {!canUseStorage() ? (
                    <p className="text-gray-700 dark:text-gray-300 font-medium">
                        This works on the website, not in the installed app. In the app you can sync with a Solid Pod.
                    </p>
                ) : usesPod ? (
                    <p className="text-gray-700 dark:text-gray-300 font-medium">
                        You're signed in with a Solid Pod, which syncs your lists already. To use another
                        storage, log out of your Pod first. The lists in your Pod stay there; they are not
                        copied to the other storage.
                    </p>
                ) : (
                    <>
                        {needsReconnect && (
                            <p role="alert" className="text-gray-700 dark:text-gray-300 font-medium">
                                Your storage no longer accepts this app. Connect it again to go on syncing.
                            </p>
                        )}
                        <StorageWidget />
                        <p className="text-sm text-gray-600 dark:text-gray-400">
                            {connected
                                ? 'After you disconnect, your lists stay in the storage and in this browser. If you then connect another storage, the lists in this browser are added to it.'
                                : 'The lists you already have in this browser are added to the storage you connect.'}
                        </p>
                    </>
                )}
            </section>

            {!usesPod && (
                <section className="space-y-3">
                    <h2 className="text-xl font-bold text-primary-900 dark:text-primary-200">Share lists too</h2>
                    <p className="text-gray-700 dark:text-gray-300">
                        <button type="button" className={linkStyles} onClick={() => setIsProviderSelectorOpen(true)}>
                            Sign in with a Solid Pod
                        </button>{' '}
                        to sync your lists and share them with the people you travel with.
                    </p>
                </section>
            )}

            <p className="text-sm text-gray-600 dark:text-gray-400">
                To remove what is stored, see <Link to="/your-data" className={linkStyles}>Your data</Link>.
            </p>

            <SolidProviderSelector
                isOpen={isProviderSelectorOpen}
                onClose={() => setIsProviderSelectorOpen(false)}
                onSelect={issuer => login(issuer)}
            />
        </div>
    )
}
