# Decisions

Decisions not covered by CLAUDE.md, newest last.

## 2026-11-29 — Environment pinning

Node 22 LTS pinned; npm ci + package-lock.json for exact installs; requirements.lock is the readable summary.

## 2026-11-29 — Next.js 16.4.6 without Cache Components

The repo was empty, so the app was created with create-next-app@16.4.6 (latest stable; needs Node >=20.9, fine on 22).
Its template turns on `cacheComponents` and `partialPrefetching` (which requires it). In Next 16, `export const dynamic`
is removed when Cache Components is on, but CLAUDE.md section 13 uses `export const dynamic = 'force-dynamic'` for
DB-reading pages. Both options are off so CLAUDE.md works as written. `serverExternalPackages` is the correct key.

## 2026-11-29 — @types/node 22

The template pins `@types/node@^20`; vitest 5 requires `^22 || >=24`. We run Node 22, so `@types/node@22` is correct.
