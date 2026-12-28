import RemoteStorage from 'remotestoragejs'
import Widget from 'remotestorage-widget'
import { MODULE_NAME, packMeUpModule, type PackMeUpStore } from './storageModule'

/**
 * rs.js and its widget. Over 1 MB, so nothing imports this file directly:
 * `loadStorage` in storage.ts loads it when somebody uses a storage.
 */

// The build of our Pages workflow has Atomic's SDK next to the app.
RemoteStorage.Atomic.loadSDK = () => import(/* @vite-ignore */ new URL('/atomic-sdk/index.mjs', location.origin).href)

export const remoteStorage = new RemoteStorage({ modules: [packMeUpModule] })
remoteStorage.access.claim(MODULE_NAME, 'rw')
remoteStorage.caching.enable(`/${MODULE_NAME}/`)
// Public ids of the Ponder Source apps, no secrets. Each provider has to know
// the address of this app before its login works.
remoteStorage.setApiKeys({
    googledrive: '682507954614-erhifm4fj4dt7ft6duto0smcp54fmi6i.apps.googleusercontent.com',
    dropbox: 'gaezgoax9khjilj',
    onedrive: '580dcb92-f05e-4ec9-ac33-48f005b8bd01',
})

export const store = (remoteStorage as unknown as Record<string, PackMeUpStore>)[MODULE_NAME]

/** Without `solidProviders` the widget leaves Solid out: Pods have their own login here. */
export const createWidget = () => new Widget(remoteStorage, { leaveOpen: true, skipInitial: true, modalBackdrop: false })
