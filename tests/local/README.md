# Local environment with fake services

The app runs on your machine with a local Postgres, a fake Neon Auth and, by default, a fake TMDB,
with sample data ready. Nothing here touches production, and nothing in `src/` imports this folder.

## Start and stop

```bash
pnpm local:up      # Docker services, migrations, sample data (only if the database is empty)
pnpm local:dev     # the app on http://localhost:3001, fake TMDB (offline)
pnpm local:dev:real-tmdb   # same, but the real TMDB (token from .env.local)
pnpm local:down    # stop, keep the data
pnpm local:reset [--scenario=full]   # wipe everything and start over
pnpm local:logs    # calls received by the fake auth and the fake TMDB
```

Needs Docker. Configuration lives in `.env.localdev`, created from `.env.localdev.example` on first
use; your `.env.local` is not read. The app uses `.next-local`, so it can run next to `pnpm dev`.

| Service   | Port  | What it stands in for |
| --------- | ----- | --------------------- |
| app       | 3001  | —                     |
| postgres  | 54330 | Neon                  |
| fake-auth | 3990  | Neon Auth             |
| fake-tmdb | 3991  | TMDB                  |

## Users

Password for all: `password-locale`.

| User                      | Role                         |
| ------------------------- | ---------------------------- |
| `anna`                    | admin                        |
| `marco`, `giulia`, `luca` | members                      |
| `ospite`                  | registered, not in the group |

The group setup code is the `BOOTSTRAP_SECRET` in `.env.localdev`.

## Scenarios

`pnpm local:seed -- --scenario=<name>` wipes the database and loads one. All of them go through the
app's services, so the data respects its rules.

| Scenario         | Content                                                                                                                                                                        |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `empty`          | Users only, no group: `/setup`, first sign-in                                                                                                                                  |
| `group`          | Group, admin, 3 members, 4 services, a pending invitation, no proposals                                                                                                        |
| `full` (default) | Plus 39 proposals, 4 watched evenings with attendance and votes, 1 cancelled, 1 postponed, all compatible features on                                                          |
| `theme`          | `full` without the open evening, with a theme announced                                                                                                                        |
| `wheel`          | `full` with the genre wheel instead of the member draw                                                                                                                         |
| `multi`          | `full` plus a second group, "Cineforum del martedì": marco admin there, anna a member, `ospite` only there; giulia and luca are not in it. Three films proposed in both groups |

The dates are relative to today (the next evening is always ahead). For the same data on another
day, pass `--now=2026-10-24T10:00:00Z`: two runs with the same `--now` give the same database.

## Making things fail

```bash
# TMDB: a service answers 503 until reset; films not checked in the last 12 h become "unverifiable"
curl -X POST localhost:3991/__control -d '{"fail":"watch-providers","status":503}'
curl -X POST localhost:3991/__control -d '{"fail":"all","status":429,"times":3}'
curl -X POST localhost:3991/__control -d '{"delayMs":3000}'
curl -X POST localhost:3991/__control -d '{"reset":true}'

# Auth: the next sign-in answers 429 ("Troppi tentativi")
curl -X POST localhost:3990/__control -d '{"fail":"sign-in","status":429,"times":1}'
```

TMDB names: `search`, `discover`, `details`, `watch-providers`, `providers`, `genres`, `all`.
Auth names: `sign-in`, `sign-up`, `get-session`, `all`.

## Real TMDB catalogue

`pnpm local:record-tmdb` rewrites `tmdb-dataset/` (120 films, region IT) from the real TMDB, with
the token in `.env.local`. It is rarely needed: the dataset is committed.

## End-to-end tests with a session

`pnpm test:e2e:session` (Docker needed) builds the app into `.next-local`, starts it on port 3101,
loads the `full` scenario, signs in through the login form and runs `tests/e2e-session/`: axe and
overflow checks on every page at 360 px and on desktop, the bugs of the analysis, the whole
life of an evening (invitation, proposals, choice, postponing, watched, vote, exclusion), and a
TMDB outage (films shown as unverifiable, no draw). It
reseeds the database, so run it when you do not need the data you have.
`REUSE_SERVER=1` skips the build when a server is already up on 3101.

## Known limits

- The fake auth sets `Secure` cookies (the SDK forces it). Chrome and Firefox accept them on
  `http://localhost`; Safari does not, use Chrome.
- Only the endpoints the app calls are implemented. Anything else is a 404 in `local:logs`: after
  upgrading `@neondatabase/auth` or changing `src/lib/tmdb/client.ts`, look there first.
- Cold starts and network latency of Neon are not reproduced: time them on Vercel.
