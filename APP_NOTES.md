# Notes on Pack Me Up

What is specific to this app. The rules that all our forks share are in
[AGENTS.md](AGENTS.md).

- **Upstream:** [timgent/pack-me-up](https://github.com/timgent/pack-me-up)
- **How the code works:** [UPSTREAM_CLAUDE.md](UPSTREAM_CLAUDE.md) is upstream's
  own guide for agents. Its rules on data, sign-in, sharing and tests explain
  the code, so read it before you change the app. When you merge from upstream,
  put their changes to `CLAUDE.md` in that file.
- **Live site:** <https://pack-me-up.pondersource.com>, published on every push
  to `main` (`.github/workflows/pages.yml`).

## Storage

Data is in PouchDB in the browser, one database per namespace, also without an
account. A person can sync it in one of two ways, never both at once:

- **A Solid Pod**, through the app's own login. This is upstream's code. Only a
  Pod has sharing and invites.
- **Another storage**, through rs.js and its widget on the page `/storage`. It
  syncs a person's own lists. Solid is not in the widget, because it has the
  login above.

| File | |
| --- | --- |
| `src/services/storage.ts` | Whether a storage is connected. Loads rs.js only then, or on `/storage`. Also takes the login of a storage out of the address. |
| `src/services/remoteStorage.ts` | rs.js, the widget and the public API keys, a chunk of its own. |
| `src/services/storageModule.ts` | The data module `pack-me-up`: `question-set`, `packing-lists/<id>` and `deleted-packing-lists`, each one JSON document. |
| `src/services/storageSync.ts` | Merges the `local` database and the storage in both directions, with the merge functions of the Pod sync. |
| `src/hooks/useStorageSync.ts` | Runs that sync after every change on either side. It is in `DatabaseContext`. |
| `src/hooks/useStorageUpdates.ts` | Gives an open list or question page what the sync brought. |

- The records of shared lists and the copies of other people's lists are not
  stored there.
- The documents are plain JSON, not the RDF that is in a Pod. The two do not
  read each other.
- Signing in to a Pod disconnects the storage. The lists stay in the storage
  and in the `local` database, and upstream's question offers to copy them to
  an empty Pod. While signed in to a Pod, no other storage can be connected.
- After disconnecting, the lists stay in this browser. Connecting another
  account adds them to that account.
- The native app has no `/storage`, because the login of a storage cannot
  return to it.

`vendor/` has our builds of rs.js and the widget, see
[REDISTRIBUTION.md](REDISTRIBUTION.md). rs.js declares an optional peer version
of `@inrupt/solid-client` that this app does not use; `overrides` in
`package.json` settles that.

## Our deployment

- Upstream runs on Vercel, we run on GitHub Pages. `middleware.ts` and
  `vercel.json` do nothing there, so `/` only answers with HTML, not with the
  Application Capability description. Pages are behind `#`, so links work on a
  static host.
- `.env.production` turns off Sentry and Vercel's analytics, which report to
  upstream's accounts, and the texts about them.
- The address of the app is in `HOSTED_CLIENT_ID_URL`
  (`src/services/solidClientIdentity.ts`) and in `public/client-id.json`. The
  Pages workflow sets `VITE_CLIENT_ID_URL` to it. A build without that setting
  registers with a Solid server by itself, which is right for localhost.
- `android/`, `ios/` and `public/.well-known/` still name upstream's address
  and app. We do not publish native apps.
- The service worker keeps files up to 2 MiB. The largest is the main script,
  1.7 MB. The rs.js chunk, 1.3 MB, is kept too, so that a connected storage also
  starts offline.

To set up once, by an owner: the Pages source of the repository on "GitHub
Actions", the DNS name `pack-me-up.pondersource.com`, and that address in the
Google, Dropbox and Microsoft app registrations of Ponder Source.

## Checks

Use Node.js 20 or later and `npm ci`.

- `npm test`
- `npm run lint`
- `npm run build`
- `npx playwright test` for the browser tests, after `npm ci --prefix e2e` and a
  build. `npx playwright test o-storage p-storage` runs only those of the
  storage. `o-storage.spec.ts` replaces rs.js with
  [e2e/rs-stub](e2e/rs-stub/README.md), in a build of its own that Playwright
  makes; `p-storage-server.spec.ts` uses the real one with a local storage
  server.
