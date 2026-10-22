# Movie Night

Private web app for a group of friends (up to 8 people). Everyone proposes movies from the TMDB catalog, an admin draws the movie of the week among those available on streaming services in Italy, and the group keeps a history of past screenings.

Stack: Next.js (App Router), TypeScript, Tailwind CSS, shadcn/ui, Neon PostgreSQL, Drizzle, Neon Auth, TMDB.

## Status

Built in phases (see `docs/PLAN.md`). Phase 1 (scaffolding) is done; database, authentication and the catalog come in later phases.

## Requirements

- Node.js >= 22 (`nvm use`)
- pnpm (`corepack enable`; the version is pinned in `package.json`)

## Getting started

```bash
pnpm install
cp .env.example .env.local   # then fill in the values
pnpm dev
```

In development the app starts even with an incomplete `.env.local` and logs the missing variables. In production, an incomplete configuration stops startup.

## Commands

| Command         | What it does                                    |
| --------------- | ----------------------------------------------- |
| `pnpm dev`      | Development server                              |
| `pnpm check`    | Typecheck, Biome (lint and format), unit tests  |
| `pnpm lint:fix` | Apply Biome fixes and formatting                |
| `pnpm build`    | Production build                                |
| `pnpm test:e2e` | End-to-end tests (Playwright, mobile + desktop) |

Full documentation (setup, Neon Auth, TMDB, bootstrap, deployment) will be completed in Phase 10.
