# Notes on Pack Me Up

What is specific to this app. The rules that all our forks share are in
[AGENTS.md](AGENTS.md).

- **Upstream:** [timgent/pack-me-up](https://github.com/timgent/pack-me-up)
- **How the code works:** [UPSTREAM_CLAUDE.md](UPSTREAM_CLAUDE.md) is upstream's
  own guide for agents. Its rules on data, sign-in, sharing and tests explain
  the code, so read it before you change the app. When you merge from upstream,
  put their changes to `CLAUDE.md` in that file.

## Checks

Use Node.js 20 or later and `npm ci`.

- `npm test`
- `npm run lint`
- `npm run build`
- `npx playwright test` for the browser tests, after a build
