import { describe, expect, it } from "vitest";
import { localServiceUrls } from "@/lib/env/local-hosts";

describe("localServiceUrls", () => {
  it("is empty for the production services", () => {
    expect(
      localServiceUrls({
        DATABASE_URL: "postgres://u:p@ep-x-pooler.eu-central-1.aws.neon.tech/db",
        NEON_AUTH_BASE_URL: "https://ep-x.neonauth.eu-central-1.aws.neon.tech/db/auth",
        TMDB_API_BASE_URL: "https://api.themoviedb.org/3",
      }),
    ).toEqual([]);
  });

  it("ignores unset and empty values", () => {
    expect(localServiceUrls({ DATABASE_URL: "", TMDB_API_BASE_URL: undefined })).toEqual([]);
  });

  it("names every service that points at this machine", () => {
    expect(
      localServiceUrls({
        DATABASE_URL: "postgres://postgres:local@localhost:54330/movie_night",
        NEON_AUTH_BASE_URL: "http://127.0.0.1:3990",
        TMDB_API_BASE_URL: "http://[::1]:3991",
      }),
    ).toEqual(["DATABASE_URL", "NEON_AUTH_BASE_URL", "TMDB_API_BASE_URL"]);
  });

  it("does not take a look-alike host for a local one", () => {
    expect(localServiceUrls({ NEON_AUTH_BASE_URL: "https://localhost.evil.example" })).toEqual([]);
  });
});
