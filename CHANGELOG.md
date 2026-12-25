# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow [Semantic Versioning](https://semver.org/).

Each version says whether it needs database migrations. Apply them (`pnpm db:migrate`) **before** deploying the version: they are additive, so the running version keeps working on the migrated database.

## [Unreleased]

## [0.1.0] - 2026-12-25

First public version.

**Migrations:** a new installation applies all of them (`0000` to `0024`).

### Added

- Groups of friends (up to 8 people, configurable) with several groups per account, invitation links, roles per group, account recovery by an admin and an audit log.
- Movie catalog from TMDB with availability on the group's streaming services (data from JustWatch); personal and shared lists, and a swipe mode.
- Weekly draw (weighted or uniform) or direct choice by an admin; redraw, postponing, "watched" and the history of past evenings.
- Optional features per group: attendance, votes, statistics, themes, variety of genres, member draw, anonymous proposals.
- Group settings for country and time zone. Changing the country drops the streaming services the new country does not have.
- Installation settings through environment variables: `TMDB_LANGUAGE`, `REGISTRATION` (`open` or `invite-only`), `DEFAULT_COUNTRY`, `DEFAULT_TIMEZONE`, `MAX_GROUP_MEMBERS`, `MAX_CREATED_GROUPS`, `GROUPS_CREATED_PER_DAY`, `NEXT_PUBLIC_SENTRY_ENVIRONMENT`. See `.env.example`.
- Rate limits on sign-in and sign-up.
- Installable as a PWA.

### Fixed

- Dates were shown and entered in the Rome time zone whatever the group's time zone.
- The TMDB and JustWatch credit was missing on the swipe, statistics and member pages.

[Unreleased]: https://github.com/maku85/movie-night/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/maku85/movie-night/releases/tag/v0.1.0
