# Movie Night

A web app for a group of friends who watch a movie together every week. Members propose movies from the TMDB catalog, an admin draws the movie of the week among those available on the group's streaming services (or picks one directly), and the group keeps the history of past evenings, with attendance and votes.

It is not a public service: you install your own copy for your group. One installation can host several groups of up to 8 people each, and a person can be in several groups with the same account.

**The interface is in Italian only.** Code, comments and documentation are in English.

## Features

- Movie catalog from TMDB, with availability on the group's streaming services in the group's country (data from JustWatch).
- Personal lists and a shared list; a swipe mode to go through the catalog.
- Weekly draw, weighted or uniform, or a direct choice by an admin; redraw, postponing, "watched".
- Optional features per group: attendance, votes, statistics, themes, variety of genres, member draw, anonymous proposals.
- Invitations by link (nobody joins a group on their own), roles per group, account recovery by an admin, audit log.
- Installable as a PWA on phones.

## What you need

- A **TMDB account** and its "API Read Access Token" (themoviedb.org → Settings → API). Each installation uses its own token.
- A **Neon project** with **Neon Auth** turned on, email verification off (the default). Neon provides both the Postgres database and the sign-in. The app does not run without them today: a plain Postgres or another auth provider is not supported yet.
- A host for a Next.js app. It is built and tested on **Vercel**. `vercel.json` pins the region to `fra1` (Frankfurt); change it to the region closest to your Neon database.
- Node.js >= 22 and pnpm on your computer, to apply the database migrations.

## Installation

1. Clone the repository and install the dependencies:

   ```bash
   pnpm install
   cp .env.example .env.local
   ```

2. Fill in `.env.local` (every variable is explained in [`.env.example`](.env.example)):

   | Variable | What it is |
   | --- | --- |
   | `DATABASE_URL` | Postgres connection string: Neon (pooled) or any other Postgres. On serverless hosting, point it at a connection pooler (each instance opens up to 5 connections) |
   | `NEON_AUTH_BASE_URL` | Neon Auth URL (Neon console → Auth) |
   | `NEON_AUTH_COOKIE_SECRET` | At least 32 characters: `openssl rand -base64 32` |
   | `TMDB_API_TOKEN` | TMDB API Read Access Token |
   | `APP_URL` | Public URL of your installation |
   | `BOOTSTRAP_SECRET` | At least 32 characters, used once to create the first group |
   | `REGISTRATION` | Optional, default `open`: `invite-only` lets people create an account only from an invitation link |
   | `DEFAULT_COUNTRY`, `DEFAULT_TIMEZONE` | Optional, default `IT` and `Europe/Rome`: what a new group starts with |
   | `MAX_GROUP_MEMBERS` | Optional, default 8 (at most 50) |
   | `MAX_CREATED_GROUPS`, `GROUPS_CREATED_PER_DAY` | Optional, default 5 and 3: groups one person can create, in all and in a day |
   | `TMDB_LANGUAGE` | Optional, default `it-IT`: language of movie titles and plots, one per installation |
   | `NEXT_PUBLIC_SENTRY_DSN` | Optional: error reporting with Sentry (`NEXT_PUBLIC_SENTRY_ENVIRONMENT` names the environment off Vercel) |

3. Apply the migrations to the Neon database: `pnpm db:migrate`.
4. Deploy to Vercel with the same variables (without the optional ones you do not use). In production the app refuses to start with an incomplete configuration, or with Neon Auth or TMDB pointing at `localhost` (those can only be the fake services of the local environment).

## First run

1. Sign up at `/register` (username and password; no email).
2. You land on `/setup`: enter the group name and the value of `BOOTSTRAP_SECRET`. You become the first admin. This works only once, while the database has no group.
3. In the group, open Profilo → Amministrazione:
   - Impostazioni: the group's country and time zone (default Italy, Europe/Rome), how the movie is chosen, the usual evening;
   - Servizi: the streaming services the group has;
   - Inviti: create invitation links and send them to your friends.

Sign-in and registration are rate limited. With `REGISTRATION=invite-only`, the address of your installation is not enough to create an account: only invitation links are (and the very first account, before any group exists).

There is no email, so there is no "forgot password": an admin can recover a member's account from Membri, with a single-use link.

## Updating

Pick a version from the [CHANGELOG](CHANGELOG.md), which says whether it needs migrations. Pull it and apply the migrations (`pnpm db:migrate`) **before** deploying it. Migrations are written to be additive, so the running version keeps working on the migrated database.

## Data sources and their terms

- Movie data and images come from [TMDB](https://www.themoviedb.org). This product uses the TMDB API but is not endorsed or certified by TMDB. TMDB's API terms apply to whoever runs an installation; commercial use needs an agreement with TMDB.
- Streaming availability comes from [JustWatch](https://www.justwatch.com), through TMDB. The app credits TMDB and JustWatch on every page that shows their data.

## Development

```bash
pnpm local:up    # Postgres, fake Neon Auth and fake TMDB in Docker, with sample data
pnpm local:dev   # the app on http://localhost:3001
```

Sample users and scenarios are described in [tests/local/README.md](tests/local/README.md). With a real `.env.local` you can also run `pnpm dev`; in development the app starts with an incomplete configuration and lists what is missing.

| Command | What it does |
| --- | --- |
| `pnpm check` | Typecheck, Biome (lint and format), unit tests |
| `pnpm format` | Apply Biome fixes and formatting |
| `pnpm test:db:up` then `pnpm test:integration` | Integration tests on a disposable Postgres (Docker) |
| `pnpm test:e2e` | End-to-end tests of the public pages (Playwright, mobile and desktop) |
| `pnpm test:e2e:session` | End-to-end tests signed in, on the local environment |
| `pnpm build` | Production build |

Stack: Next.js (App Router), React, TypeScript, Tailwind CSS, shadcn/ui, Drizzle ORM, Neon Postgres and Neon Auth, TMDB.

### Database

Migrations live in `src/lib/db/migrations` and are generated by Drizzle Kit from `src/lib/db/schema` (`pnpm db:generate`). Never edit an applied migration: change the schema and generate a new one. Integration tests rebuild the schema from the migration files on every run, with node-postgres against Postgres 18 (the same major version as Neon); the app uses the Neon WebSocket driver, which `pnpm db:check` covers.

### How groups work

- **The group is in the address.** Pages live under `/g/<slug>/…` and the API under `/api/g/<slug>/…`; there is no "current group" on the server, so two tabs on two groups never mix. A non-member and an unknown slug get the same 404.
- **`/`** opens the group used last (a cookie, only a hint), the only group, or the list at `/groups`.
- **Creating a group**: anyone who administers a group can create another from `/groups/new` (up to 5 per person, 3 a day).
- **The profile is global** (name, username); the role is per group. A person can leave a group unless they are its last admin.
- **Deleting a group** (Impostazioni, at the bottom) removes everything in it for good.

### API

Everything about a group is under `/api/g/<slug>/…` (see `src/app/api/g/[slug]`), and every route checks the role of the signed-in person in that group. `GET /api/me` returns the profile and the groups. Writes (`POST`, `PUT`, `PATCH`, `DELETE`) are refused when the `Origin` header is not the app's.

TMDB data is cached: availability for 12 hours, movie details for 7 days.

## License

[GNU Affero General Public License v3.0](LICENSE). If you run a modified version for other people over a network, you must offer them its source code.
