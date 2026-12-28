# PCS: instructions for AI agents

Read first: [docs/AI_AGENT_CONTEXT.md](../docs/AI_AGENT_CONTEXT.md) (architecture, relay protocol, API,
codebase map, change log) and [CURRENT_PROJECT_STATUS.md](../CURRENT_PROJECT_STATUS.md) (what works,
tests, remaining work). Builds for phones and TVs: [docs/MOBILE_BUILDS.md](../docs/MOBILE_BUILDS.md).

## Working rules

- Every fix or feature on its own branch, committed, then merged into `dev` with `--no-ff`. `master` is
  untouched; there is no remote.
- Commits as Sahil Kumar <sahilsujeet1@gmail.com> (set in the repo config).
- Write tests with the change and run the affected suites (`backend`, `client-service`, `frontend`:
  `npx jest`; end to end: `npm run e2e:smoke`). Merge only on passing results.
- After a change, update `docs/AI_AGENT_CONTEXT.md` (change log) and `CURRENT_PROJECT_STATUS.md`.
- Never commit `.env`, `.local/pgdata`, `frontend/dist`, `frontend/android`, `frontend/ios`, or `PCS.zip`.
