import { Pool as NeonPool } from "@neondatabase/serverless";
import { Pool as PgPool } from "pg";
import { describe, expect, it } from "vitest";
import { createDb, isLocalDatabaseUrl, isNeonDatabaseUrl } from "@/lib/db/create-db";

describe("isLocalDatabaseUrl", () => {
  it.each([
    "postgres://u:p@localhost:54330/db",
    "postgres://u:p@127.0.0.1:5432/db",
    "postgresql://u:p@[::1]:5432/db",
  ])("treats %s as local", (url) => {
    expect(isLocalDatabaseUrl(url)).toBe(true);
  });

  it.each([
    "postgres://u:p@ep-cool-123-pooler.eu-central-1.aws.neon.tech/db",
    "postgres://u:p@localhost.evil.example/db",
    "postgres://u:p@db.internal/db",
    "not a url",
  ])("treats %s as remote", (url) => {
    expect(isLocalDatabaseUrl(url)).toBe(false);
  });
});

describe("isNeonDatabaseUrl", () => {
  it.each([
    "postgres://u:p@ep-cool-123-pooler.eu-central-1.aws.neon.tech/db?sslmode=require",
    "postgresql://u:p@ep-x.neon.tech/db",
  ])("treats %s as Neon", (url) => {
    expect(isNeonDatabaseUrl(url)).toBe(true);
  });

  it.each([
    "postgres://u:p@localhost:54330/db",
    "postgres://u:p@db.abcd.supabase.co:5432/db",
    "postgres://u:p@neon.tech.evil.example/db",
    "postgres://u:p@evilneon.tech/db",
    "not a url",
  ])("treats %s as another Postgres", (url) => {
    expect(isNeonDatabaseUrl(url)).toBe(false);
  });
});

describe("createDb", () => {
  it("uses the Neon driver for Neon and node-postgres for any other host", async () => {
    const local = createDb("postgres://u:p@localhost:54330/db");
    const selfHosted = createDb("postgres://u:p@db.internal:5432/db");
    const neon = createDb("postgres://u:p@ep-x.neon.tech/db");
    expect(local.pool).toBeInstanceOf(PgPool);
    expect(selfHosted.pool).toBeInstanceOf(PgPool);
    expect(neon.pool).toBeInstanceOf(NeonPool);
    await Promise.all([local.pool.end(), selfHosted.pool.end(), neon.pool.end()]);
  });
});
