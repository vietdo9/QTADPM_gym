# Implementation contracts

This is the initial integration contract for parallel feature work. Preserve legacy HTTP routes and response shapes wherever practical; new APIs should be additive.

## Server and persistence

- `server/db.mjs` exports `createPool(config = {})`, `query(sql, params)`, `withTransaction(callback)`, `getPool()`, and `closePool()`. The pool defaults to a local development connection against database `nhiptap_v2`, reads configuration from environment variables, and rejects any database name other than `nhiptap_v2`.
- `server/state.mjs` exports `readState()`, `writeState(next)`, and `withStateTransaction(mutator)`. State APIs are async and return JSON-compatible values.
- `server/log.mjs` exports `log(level, message, details?)` and `requestLogger(req, res, next)`.
- `server/http.mjs` owns HTTP routing and JSON/static response helpers. It composes feature modules and retains baseline routes.
- Feature route modules export `register*(router, deps)` or a route map, with dependencies injected rather than opening their own pools.
- DB schema changes live in ordered SQL files under `db/migrations/` and are safe to reapply where feasible.

## Web feature modules and shell

- `web/main.mjs` owns startup, dependency wiring, and top-level page composition.
- `web/model.mjs` owns browser API access and app state; its exported functions are async where network-backed.
- Feature modules follow the baseline division: `access.mjs`, `workout.mjs`, `planning.mjs`, `progress.mjs`, `squat.mjs`, `camera.mjs`, `admin.mjs`, and `ui.mjs`. Each exports named functions and receives shared model/UI dependencies explicitly.
- `web/index.html` is the shell, `web/styles.css` the shared design system. Feature modules may add narrowly scoped styles or markup, but should not duplicate shell ownership.
- Keep browser code native ESM and retain compatible baseline route names and business semantics.

## Tests, build, and configuration

- Tests use Node's built-in `node:test` runner under `test/*.test.mjs`; no external service is required for unit tests.
- `npm test` is the canonical verification command. DB integration tests must be explicitly gated by environment and use only `nhiptap_v2`.
- `.env.example` documents local-only settings without secret values. `npm start` launches the local demo server on port 8791 unless overridden.
- Android wrapper sources remain in `android/`; build scripts must reference the local server and document prerequisites.

