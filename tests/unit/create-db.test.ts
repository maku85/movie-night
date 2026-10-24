import { Pool as NeonPool } from "@neondatabase/serverless";
import { Pool as PgPool } from "pg";
import { describe, expect, it } from "vitest";
import { createDb, isLocalDatabaseUrl } from "@/lib/db/create-db";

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

describe("createDb", () => {
  it("uses node-postgres for a local host and the Neon driver otherwise", async () => {
    const local = createDb("postgres://u:p@localhost:54330/db");
    const remote = createDb("postgres://u:p@ep-x.neon.tech/db");
    expect(local.pool).toBeInstanceOf(PgPool);
    expect(remote.pool).toBeInstanceOf(NeonPool);
    await Promise.all([local.pool.end(), remote.pool.end()]);
  });
});
