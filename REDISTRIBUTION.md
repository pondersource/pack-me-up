# Redistribution

Pack Me Up is by [Tim Gent](https://github.com/timgent/pack-me-up). Its license
is in [LICENSE](LICENSE). This fork adds these parts by others, which are in
`vendor/` and in the published web app:

| Part | License |
| --- | --- |
| [remoteStorage.js](https://github.com/pondersource/remotestorage.js), `remotestoragejs-2.0.0-beta.10-pondersource.10-atomic.1.tgz` | MIT |
| [remotestorage-widget](https://github.com/remotestorage/remotestorage-widget), `remotestorage-widget-1.8.2-pondersource.6-atomic.1.tgz` | MIT |

Both are builds of Ponder Source with more storages than the original. The
first has the license text of remoteStorage.js and lists the licenses of the
libraries inside it. The published app also has the SDK of
[Atomic](https://github.com/ontola/atomic-server) (MIT), which the Pages
workflow builds from its source.
