// Records the dataset served by the fake TMDB (tests/local/fake-tmdb). Read-only calls with the
// personal token from .env.local; responses are stored as they arrive, minus fields the app never
// reads (the long tail of cast, crew and translations, and the watch offers of other countries).
// Run: pnpm local:record-tmdb
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseEnv } from "node:util";

const REGION = "IT";
const LANGUAGE = "it-IT";
const BASE_URL = "https://api.themoviedb.org/3";
const OUT = join("tests", "local", "tmdb-dataset");
const PROVIDER_NAMES = ["Netflix", "Amazon Prime Video", "Disney Plus", "Rai Play"];
const DISCOVER_PAGES = 3;
const MAX_MOVIES = 120;
const WRITER_JOBS = new Set(["Writer", "Screenplay", "Story", "Novel"]);
const CAST_LIMIT = 20;
const CONCURRENCY = 4;

const token = parseEnv(readFileSync(".env.local", "utf8")).TMDB_API_TOKEN;
if (!token) {
  throw new Error("TMDB_API_TOKEN is missing in .env.local");
}

// biome-ignore lint/suspicious/noExplicitAny: raw TMDB bodies are stored, not interpreted
type Json = Record<string, any>;

async function get(path: string, params: Record<string, string | number> = {}): Promise<Json> {
  const url = new URL(`${BASE_URL}${path}`);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, String(value));
  }
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    });
    if (response.ok) {
      return (await response.json()) as Json;
    }
    if (attempt >= 3 || (response.status !== 429 && response.status < 500)) {
      throw new Error(`${response.status} for ${path}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** attempt));
  }
}

function write(relative: string, data: unknown) {
  const file = join(OUT, relative);
  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, `${JSON.stringify(data)}\n`);
}

async function inBatches<T>(items: T[], task: (item: T) => Promise<void>) {
  for (let i = 0; i < items.length; i += CONCURRENCY) {
    await Promise.all(items.slice(i, i + CONCURRENCY).map(task));
  }
}

async function main() {
  rmSync(OUT, { recursive: true, force: true });

  const providers = await get("/watch/providers/movie", {
    watch_region: REGION,
    language: LANGUAGE,
  });
  write("providers.json", providers);
  write("genres.json", await get("/genre/movie/list", { language: LANGUAGE }));

  const wanted = PROVIDER_NAMES.map((name) => {
    const found = providers.results.find((p: Json) => p.provider_name === name);
    if (!found) {
      throw new Error(`Provider "${name}" not in the ${REGION} catalogue`);
    }
    return found.provider_id as number;
  });

  const discoverParams = { language: LANGUAGE, include_adult: "false", sort_by: "popularity.desc" };
  // One list per source, merged round-robin so the cap does not cut the last providers out.
  const lists: number[][] = [];
  for (const providerId of wanted) {
    const list: number[] = [];
    for (let page = 1; page <= DISCOVER_PAGES; page++) {
      const result = await get("/discover/movie", {
        ...discoverParams,
        watch_region: REGION,
        with_watch_providers: providerId,
        with_watch_monetization_types: "flatrate",
        page,
      });
      list.push(...result.results.map((movie: Json) => movie.id as number));
    }
    lists.push(list);
  }
  lists.push(
    (await get("/discover/movie", { ...discoverParams, page: 1 })).results.map(
      (movie: Json) => movie.id as number,
    ),
  );
  const ids: number[] = [];
  for (let i = 0; ids.length < MAX_MOVIES && lists.some((list) => i < list.length); i++) {
    for (const list of lists) {
      if (i < list.length && !ids.includes(list[i]) && ids.length < MAX_MOVIES) {
        ids.push(list[i]);
      }
    }
  }
  console.log(`Recording ${ids.length} films`);

  await inBatches(ids, async (id) => {
    const details = await get(`/movie/${id}`, {
      language: LANGUAGE,
      append_to_response: "videos,credits,translations",
      include_video_language: "it,en",
    });
    details.credits = {
      cast: (details.credits?.cast ?? []).slice(0, CAST_LIMIT),
      crew: (details.credits?.crew ?? []).filter(
        (m: Json) => m.job === "Director" || WRITER_JOBS.has(m.job),
      ),
    };
    details.translations = {
      translations: (details.translations?.translations ?? []).filter((t: Json) =>
        ["en", "it"].includes(t.iso_639_1),
      ),
    };
    write(`movies/${id}.json`, details);

    const offers = await get(`/movie/${id}/watch/providers`);
    write(`watch/${id}.json`, {
      id: offers.id,
      results: { [REGION]: offers.results?.[REGION] ?? {} },
    });
  });

  console.log(`Dataset written to ${OUT}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
