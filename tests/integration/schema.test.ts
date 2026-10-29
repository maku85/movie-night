import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { createTestDb } from "./test-db";

const { db, pool } = createTestDb();
afterAll(() => pool.end());

// Column names from SPEC §6, minus the fields removed by PLAN M1 (automatic selection),
// plus the documented additions (decisions D3, F2-6, D7, F4-2).
const expectedColumns: Record<string, string[]> = {
  profiles: [
    "id",
    "auth_user_id",
    "username",
    "auth_email",
    "display_name",
    "avatar_url",
    "avatar_color",
    "avatar_creature",
    "created_at",
    "updated_at",
  ],
  groups: [
    "id",
    "name",
    "slug",
    "previous_slug",
    "created_by_profile_id",
    "created_at",
    "updated_at",
  ],
  memberships: ["id", "group_id", "profile_id", "role", "joined_at"],
  invitations: [
    "id",
    "group_id",
    "token_hash",
    "created_by",
    "expires_at",
    "consumed_at",
    "recovers_membership_id",
    "revoked_at",
    "created_at",
  ],
  movies: [
    "id",
    "tmdb_id",
    "title",
    "original_title",
    "overview",
    "release_date",
    "runtime_minutes",
    "poster_path",
    "backdrop_path",
    "extras",
    "genres",
    "metadata_updated_at",
    "created_at",
  ],
  watchlist_entries: ["id", "group_id", "profile_id", "movie_id", "created_at"],
  watchlist_dismissals: ["id", "group_id", "profile_id", "movie_id", "created_at"],
  group_providers: ["id", "group_id", "tmdb_provider_id", "provider_name", "created_at"],
  movie_availability_cache: [
    "id",
    "movie_id",
    "region",
    "provider_id",
    "monetization_type",
    "checked_at",
    "expires_at",
  ],
  movie_availability_checks: ["id", "movie_id", "region", "has_offers", "checked_at", "expires_at"],
  group_settings: [
    "id",
    "group_id",
    "selection_method",
    "timezone",
    "country_code",
    "include_rentals",
    "screening_day_of_week",
    "screening_time",
    "announced_screening_at",
    "updated_by",
    "updated_at",
  ],
  group_features: ["id", "group_id", "feature", "enabled", "config", "updated_by", "updated_at"],
  screenings: [
    "id",
    "group_id",
    "movie_id",
    "status",
    "selection_method",
    "selection_source",
    "selected_at",
    "scheduled_for",
    "watched_at",
    "selected_by",
    "original_scheduled_for",
    "created_at",
    "updated_at",
  ],
  screening_attendance: ["id", "screening_id", "profile_id", "status", "updated_at"],
  evening_attendance: ["id", "group_id", "profile_id", "scheduled_for", "status", "updated_at"],
  screening_ratings: [
    "id",
    "screening_id",
    "profile_id",
    "score",
    "comment",
    "created_at",
    "updated_at",
  ],
  screening_events: [
    "id",
    "screening_id",
    "actor_profile_id",
    "event_type",
    "previous_status",
    "new_status",
    "payload",
    "created_at",
  ],
  selection_runs: [
    "id",
    "group_id",
    "triggered_by",
    "status",
    "screening_id",
    "reason",
    "created_at",
    "finished_at",
  ],
  rate_limits: ["key", "window_start", "count"],
  audit_logs: [
    "id",
    "group_id",
    "actor_profile_id",
    "action",
    "entity_type",
    "entity_id",
    "details",
    "created_at",
  ],
};

describe("database schema", () => {
  it("matches the specified tables and column names", async () => {
    const result = await db.execute<{ table_name: string; column_name: string }>(sql`
      SELECT table_name, column_name FROM information_schema.columns
      WHERE table_schema = 'public'
    `);
    const actual: Record<string, string[]> = {};
    for (const { table_name, column_name } of result.rows) {
      actual[table_name] = [...(actual[table_name] ?? []), column_name];
    }

    expect(Object.keys(actual).sort()).toEqual(Object.keys(expectedColumns).sort());
    for (const [table, columns] of Object.entries(expectedColumns)) {
      expect(actual[table]?.sort(), table).toEqual([...columns].sort());
    }
  });

  it("stores every timestamp with a time zone", async () => {
    const result = await db.execute<{ column: string }>(sql`
      SELECT table_name || '.' || column_name AS column FROM information_schema.columns
      WHERE table_schema = 'public' AND data_type = 'timestamp without time zone'
    `);
    expect(result.rows.map((row) => row.column)).toEqual([]);
  });
});
