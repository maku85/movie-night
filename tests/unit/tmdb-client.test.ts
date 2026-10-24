import { describe, expect, it, vi } from "vitest";
import { createTmdbClient } from "@/lib/tmdb/client";
import { TmdbError } from "@/lib/tmdb/types";
import details from "../fixtures/tmdb/details.json";
import noItalian from "../fixtures/tmdb/details-no-italian-overview.json";
import discover from "../fixtures/tmdb/discover.json";
import genres from "../fixtures/tmdb/genres.json";
import providers from "../fixtures/tmdb/providers-it.json";
import search from "../fixtures/tmdb/search.json";
import watch from "../fixtures/tmdb/watch-providers.json";

const TOKEN = "secret-token-value";

const json = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
    ...init,
  });

type Handler = (url: URL, init: RequestInit | undefined) => Response | Promise<Response>;

function setup(
  handler: Handler | Response[],
  overrides: Partial<Parameters<typeof createTmdbClient>[0]> = {},
) {
  const queue = Array.isArray(handler) ? [...handler] : null;
  const fetchMock = vi.fn(async (input: URL | string, init?: RequestInit) => {
    const url = new URL(String(input));
    if (queue) {
      const next = queue.shift();
      if (!next) throw new Error("no more responses queued");
      return next;
    }
    return (handler as Handler)(url, init);
  });
  const sleep = vi.fn(async (_ms: number) => undefined);
  const client = createTmdbClient({
    token: TOKEN,
    fetch: fetchMock as unknown as typeof fetch,
    sleep,
    ...overrides,
  });
  return { client, fetchMock, sleep };
}

describe("responses are normalised", () => {
  it("search: maps fields, nulls missing posters and empty dates", async () => {
    const { client } = setup(() => json(search));
    const page = await client.searchMovies({ query: "interstellar" });

    expect(page).toMatchObject({ page: 1, totalPages: 2, totalResults: 28 });
    expect(page.results[0]).toMatchObject({
      tmdbId: 157336,
      title: "Interstellar",
      releaseDate: "2014-11-04",
      posterPath: "/bMKiLh0mES4Uiococ240lbbTGXQ.jpg",
      genreIds: [12, 18, 878],
    });
    expect(page.results.some((m) => m.posterPath === null)).toBe(true);
    expect(page.results.some((m) => m.releaseDate === null)).toBe(true);
    for (const movie of page.results) {
      expect(movie.releaseDate === null || /^\d{4}-\d{2}-\d{2}$/.test(movie.releaseDate)).toBe(
        true,
      );
    }
  });

  it("details: runtime and genres", async () => {
    const { client } = setup(() => json(details));
    const movie = await client.getMovieDetails(157336);
    expect(movie).toMatchObject({ tmdbId: 157336, runtimeMinutes: 169, releaseDate: "2014-11-04" });
    expect(movie.genres).toContainEqual({ id: 878, name: "Fantascienza" });
  });

  it("details: trailer, people and numbers come from the same call", async () => {
    const { client, fetchMock } = setup(() => json(details));
    const { extras } = await client.getMovieDetails(157336);

    const url = new URL(String(fetchMock.mock.calls[0][0]));
    expect(url.searchParams.get("append_to_response")).toBe("videos,credits,translations");
    expect(url.searchParams.get("include_video_language")).toBe("it,en");
    expect(extras).toMatchObject({
      tagline: "La fine del mondo non sarà la nostra fine.",
      originalLanguage: "en",
      countries: ["GB", "US"],
      directors: ["Christopher Nolan"],
      writers: ["Jonathan Nolan", "Christopher Nolan"],
    });
    expect(extras.voteAverage).toBeGreaterThan(8);
    expect(extras.cast).toHaveLength(8);
    expect(extras.cast[0].name).toBe("Matthew McConaughey");
    const trailers = details.videos.results.filter(
      (v) => v.type === "Trailer" && v.site === "YouTube",
    );
    // The most recent official Italian trailer wins over the newer English ones.
    expect(extras.trailerKey).toBe(
      trailers
        .filter((v) => v.iso_639_1 === "it")
        .sort((a, b) => b.published_at.localeCompare(a.published_at))[0].key,
    );
  });

  it("details: keeps the English plot, from the same call, only when there is no Italian one", async () => {
    const { client, fetchMock } = setup(() => json(noItalian));
    const { overview, extras } = await client.getMovieDetails(1404791);

    expect(overview).toBe("");
    expect(extras.fallbackOverview).toMatch(/^After losing their child/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(
      new URL(String(fetchMock.mock.calls[0][0])).searchParams.get("append_to_response"),
    ).toContain("translations");

    const italian = setup(() => json(details));
    expect((await italian.client.getMovieDetails(157336)).extras.fallbackOverview).toBeNull();
  });

  it("details: no fallback when the translations are missing or have no English plot", async () => {
    const { translations: _t, ...bare } = noItalian;
    expect(
      (await setup(() => json(bare)).client.getMovieDetails(1)).extras.fallbackOverview,
    ).toBeNull();
    const noEnglish = { ...noItalian, translations: { translations: [] } };
    expect(
      (await setup(() => json(noEnglish)).client.getMovieDetails(1)).extras.fallbackOverview,
    ).toBeNull();
  });

  it("details: a response without videos and credits has empty extras", async () => {
    const { videos: _v, credits: _c, tagline: _t, ...bare } = details;
    const { client } = setup(() => json(bare));
    expect((await client.getMovieDetails(157336)).extras).toMatchObject({
      tagline: null,
      directors: [],
      cast: [],
      trailerKey: null,
    });
  });

  it("details: a runtime of 0 means unknown", async () => {
    const { client } = setup(() => json({ ...details, runtime: 0 }));
    expect((await client.getMovieDetails(1)).runtimeMinutes).toBeNull();
  });

  it("watch providers: offers of the requested country only, region case-insensitive", async () => {
    const { client } = setup(() => json(watch));
    const offers = await client.getMovieWatchProviders(157336, "it");
    expect(offers).toContainEqual({ providerId: 8, monetizationType: "flatrate" });
    expect(offers).toContainEqual({ providerId: 10, monetizationType: "rent" });
    expect(offers).toContainEqual({ providerId: 10, monetizationType: "buy" });
    expect(new Set(offers.map((o) => `${o.providerId}:${o.monetizationType}`)).size).toBe(
      offers.length,
    );
  });

  it("watch providers: a country without data means no offers", async () => {
    const { client } = setup(() => json(watch));
    expect(await client.getMovieWatchProviders(157336, "JP")).toEqual([]);
  });

  it("provider catalog: asks for the region and lists providers by priority", async () => {
    const { client, fetchMock } = setup(() => json(providers));
    const list = await client.getAvailableProviders("it");
    expect(new URL(String(fetchMock.mock.calls[0]?.[0])).searchParams.get("watch_region")).toBe(
      "IT",
    );
    expect(list).toContainEqual({ id: 8, name: "Netflix", logoPath: expect.stringMatching(/^\//) });
    expect(list.map((p) => p.id)).toContain(119);
  });

  it("genres", async () => {
    const { client } = setup(() => json(genres));
    expect(await client.getGenres()).toContainEqual({ id: 878, name: "Fantascienza" });
  });

  it("discover: sends the streaming filters", async () => {
    const { client, fetchMock } = setup(() => json(discover));
    const page = await client.discoverMovies({
      region: "IT",
      providerIds: [8, 119],
      monetizationTypes: ["flatrate"],
      genreId: 878,
      year: 2014,
      page: 2,
    });
    const params = new URL(String(fetchMock.mock.calls[0]?.[0])).searchParams;
    expect(params.get("with_watch_providers")).toBe("8|119");
    expect(params.get("with_watch_monetization_types")).toBe("flatrate");
    expect(params.get("watch_region")).toBe("IT");
    expect(params.get("with_genres")).toBe("878");
    expect(params.get("primary_release_year")).toBe("2014");
    expect(params.get("page")).toBe("2");
    expect(page.results.length).toBeGreaterThan(0);
  });
});

describe("discover filters", () => {
  const base = { region: "IT", providerIds: [8], monetizationTypes: ["flatrate" as const] };
  const paramsOf = async (filters: object) => {
    const { client, fetchMock } = setup(() => json(discover));
    await client.discoverMovies({ ...base, ...filters });
    return new URL(String(fetchMock.mock.calls[0]?.[0])).searchParams;
  };

  it("sorts by popularity with no extra limits by default", async () => {
    const params = await paramsOf({});
    expect(params.get("sort_by")).toBe("popularity.desc");
    for (const key of [
      "vote_average.gte",
      "vote_count.gte",
      "with_runtime.lte",
      "with_original_language",
    ]) {
      expect(params.has(key), key).toBe(false);
    }
  });

  it("asks for enough votes when sorting by rating", async () => {
    const params = await paramsOf({ sort: "rating" });
    expect(params.get("sort_by")).toBe("vote_average.desc");
    expect(params.get("vote_count.gte")).toBe("300");
  });

  it("keeps unreleased films out of the newest first", async () => {
    const params = await paramsOf({ sort: "newest" });
    expect(params.get("sort_by")).toBe("primary_release_date.desc");
    expect(params.get("primary_release_date.lte")).toBe(new Date().toISOString().slice(0, 10));
  });

  it("sends minimum rating with a vote floor, runtime between 40 min and the limit, and language", async () => {
    const params = await paramsOf({ minRating: 7, maxRuntimeMinutes: 120, language: "it" });
    expect(params.get("vote_average.gte")).toBe("7");
    expect(params.get("vote_count.gte")).toBe("100");
    expect(params.get("with_runtime.lte")).toBe("120");
    expect(params.get("with_runtime.gte")).toBe("40");
    expect(params.get("with_original_language")).toBe("it");
  });
});

describe("requests", () => {
  it("authenticates with the bearer token and asks for Italian", async () => {
    const { client, fetchMock } = setup(() => json(search));
    await client.searchMovies({ query: "dune", page: 2, year: 2021 });

    const call = fetchMock.mock.calls[0];
    const url = new URL(String(call?.[0]));
    const headers = (call?.[1]?.headers ?? {}) as Record<string, string>;
    expect(headers.Authorization).toBe(`Bearer ${TOKEN}`);
    expect(url.pathname).toBe("/3/search/movie");
    expect(url.searchParams.get("language")).toBe("it-IT");
    expect(url.searchParams.get("query")).toBe("dune");
    expect(url.searchParams.get("page")).toBe("2");
    expect(url.searchParams.get("primary_release_year")).toBe("2021");
    expect(url.searchParams.get("include_adult")).toBe("false");
    expect(url.searchParams.has("api_key")).toBe(false);
  });

  it("keeps the page inside what TMDB accepts", async () => {
    const { client, fetchMock } = setup(() => json(search));
    await client.searchMovies({ query: "a", page: 0 });
    await client.searchMovies({ query: "a", page: 99999 });
    const pages = fetchMock.mock.calls.map((c) => new URL(String(c[0])).searchParams.get("page"));
    expect(pages).toEqual(["1", "500"]);
  });

  it("encodes the query safely and can point at another server", async () => {
    const { client, fetchMock } = setup(() => json(search), {
      baseUrl: "http://localhost:4010/3/",
    });
    await client.searchMovies({ query: "a&b=c d" });
    const url = new URL(String(fetchMock.mock.calls[0]?.[0]));
    expect(url.origin).toBe("http://localhost:4010");
    expect(url.searchParams.get("query")).toBe("a&b=c d");
    expect([...url.searchParams.keys()]).not.toContain("b");
  });
});

describe("failures", () => {
  const failing = (status: number, headers: Record<string, string> = {}) =>
    new Response("{}", { status, headers });

  it("retries a 429 waiting as long as TMDB asks, then succeeds", async () => {
    const { client, fetchMock, sleep } = setup([
      failing(429, { "retry-after": "2" }),
      json(search),
    ]);
    await client.searchMovies({ query: "x" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(2000);
  });

  it("never waits more than a few seconds, whatever Retry-After says", async () => {
    const { client, sleep } = setup([failing(429, { "retry-after": "600" }), json(search)]);
    await client.searchMovies({ query: "x" });
    expect(sleep).toHaveBeenCalledWith(5000);
  });

  it("backs off exponentially on server errors", async () => {
    const { client, sleep } = setup([failing(500), failing(502), json(search)]);
    await client.searchMovies({ query: "x" });
    expect(sleep.mock.calls.map((c) => c[0])).toEqual([500, 1000]);
  });

  it("gives up after the retries: unavailable for 5xx", async () => {
    const { client, fetchMock } = setup(() => failing(503));
    await expect(client.searchMovies({ query: "x" })).rejects.toMatchObject({
      kind: "unavailable",
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("gives up after the retries: rate_limited for 429", async () => {
    const { client } = setup(() => failing(429));
    await expect(client.searchMovies({ query: "x" })).rejects.toMatchObject({
      kind: "rate_limited",
    });
  });

  it("treats a network error or a timeout as unavailable, after retrying", async () => {
    const { client, fetchMock } = setup(() => {
      throw new TypeError("fetch failed");
    });
    await expect(client.getMovieDetails(1)).rejects.toMatchObject({ kind: "unavailable" });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("does not retry errors that retrying cannot fix", async () => {
    for (const [status, kind] of [
      [404, "not_found"],
      [401, "unauthorized"],
      [422, "bad_request"],
    ] as const) {
      const { client, fetchMock } = setup(() => failing(status));
      await expect(client.getMovieDetails(1)).rejects.toMatchObject({ kind, status });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    }
  });

  it("rejects a response that is not JSON or has the wrong shape", async () => {
    const notJson = setup(() => new Response("<html>", { status: 200 }));
    await expect(notJson.client.getGenres()).rejects.toMatchObject({ kind: "invalid_response" });

    const wrongShape = setup(() => json({ page: 1, results: "nope" }));
    await expect(wrongShape.client.searchMovies({ query: "x" })).rejects.toMatchObject({
      kind: "invalid_response",
    });
  });

  it("never puts the token in an error", async () => {
    const { client } = setup(() => failing(401));
    const error = await client.getGenres().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(TmdbError);
    expect(JSON.stringify(error)).not.toContain(TOKEN);
    expect((error as Error).message).not.toContain(TOKEN);
  });
});

describe("the error class", () => {
  // Next bundles pages and route handlers apart, each with its own copy of this module, while the
  // client lives on globalThis: an error thrown by one copy is caught by code holding the other.
  it("is recognised by another copy of the module", async () => {
    vi.resetModules();
    const other = await import("@/lib/tmdb/types");
    expect(other.TmdbError).not.toBe(TmdbError);
    expect(new other.TmdbError("unavailable", "down", 503)).toBeInstanceOf(TmdbError);
    expect(new TmdbError("unavailable", "down", 503)).toBeInstanceOf(other.TmdbError);
    expect(new Error("down")).not.toBeInstanceOf(TmdbError);
    expect({ name: "TmdbError", kind: "unavailable" }).not.toBeInstanceOf(TmdbError);
  });
});
