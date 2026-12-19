// Stand-in for the TMDB v3 API for the local environment. Plain Node, no dependencies. It serves
// the dataset recorded by tests/local/record-tmdb.ts and implements only the endpoints that
// src/lib/tmdb/client.ts calls. Nothing in src/ knows it exists.
import { readdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";

const PORT = Number(process.env.PORT ?? 3991);
const DATASET = process.env.DATASET_DIR ?? join(import.meta.dirname, "..", "tmdb-dataset");
const PAGE_SIZE = 20;

const readJson = (...parts) => JSON.parse(readFileSync(join(DATASET, ...parts), "utf8"));
const providers = readJson("providers.json");
const genres = readJson("genres.json");
/** @type {Map<number, any>} */
const movies = new Map();
/** @type {Map<number, any>} */
const watch = new Map();
for (const file of readdirSync(join(DATASET, "movies"))) {
  const movie = readJson("movies", file);
  movies.set(movie.id, movie);
  watch.set(movie.id, readJson("watch", file));
}

const NOT_FOUND = {
  success: false,
  status_code: 34,
  status_message: "The resource you requested could not be found.",
};

// Faults on request: { "fail": "watch-providers" | "search" | "discover" | "details" | "providers"
// | "genres" | "all", "status": 503, "times": 2 } (times omitted = until reset),
// { "delayMs": 3000 }, { "reset": true }.
let failures = [];
let delayMs = 0;

const normalize = (text) =>
  String(text ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/** The list-shaped record TMDB returns from search and discover. */
function summary(movie) {
  return {
    adult: false,
    backdrop_path: movie.backdrop_path,
    genre_ids: movie.genres.map((genre) => genre.id),
    id: movie.id,
    original_language: movie.original_language,
    original_title: movie.original_title,
    overview: movie.overview,
    popularity: movie.popularity ?? 0,
    poster_path: movie.poster_path,
    release_date: movie.release_date,
    title: movie.title,
    video: false,
    vote_average: movie.vote_average,
    vote_count: movie.vote_count,
  };
}

function paginate(list, pageParam) {
  const page = Math.max(1, Number(pageParam) || 1);
  return {
    page,
    results: list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map(summary),
    total_pages: Math.max(1, Math.ceil(list.length / PAGE_SIZE)),
    total_results: list.length,
  };
}

const inList = (value) => (value ? String(value).split(/[|,]/).filter(Boolean) : []);

function offersIn(movieId, region) {
  return watch.get(movieId)?.results?.[region] ?? {};
}

function discover(q) {
  const region = q.get("watch_region") ?? "IT";
  const providerIds = inList(q.get("with_watch_providers")).map(Number);
  const monetization = inList(q.get("with_watch_monetization_types"));
  const genre = q.get("with_genres") ? Number(q.get("with_genres")) : null;
  const year = q.get("primary_release_year");
  const minRating = q.get("vote_average.gte");
  const minVotes = q.get("vote_count.gte");
  const maxRuntime = q.get("with_runtime.lte");
  const minRuntime = q.get("with_runtime.gte");
  const language = q.get("with_original_language");
  const releasedBy = q.get("primary_release_date.lte");

  const matches = [...movies.values()].filter((movie) => {
    if (providerIds.length > 0) {
      const offers = offersIn(movie.id, region);
      const types = monetization.length > 0 ? monetization : Object.keys(offers);
      const available = types.some((type) =>
        (offers[type] ?? []).some((offer) => providerIds.includes(offer.provider_id)),
      );
      if (!available) {
        return false;
      }
    }
    return (
      (genre === null || movie.genres.some((g) => g.id === genre)) &&
      (!year || (movie.release_date ?? "").startsWith(year)) &&
      (!minRating || (movie.vote_average ?? 0) >= Number(minRating)) &&
      (!minVotes || (movie.vote_count ?? 0) >= Number(minVotes)) &&
      (!maxRuntime || (movie.runtime ?? 0) <= Number(maxRuntime)) &&
      (!minRuntime || (movie.runtime ?? 0) >= Number(minRuntime)) &&
      (!language || movie.original_language === language) &&
      (!releasedBy || (movie.release_date ?? "") <= releasedBy)
    );
  });

  const sort = q.get("sort_by") ?? "popularity.desc";
  const key = {
    "popularity.desc": (m) => m.popularity ?? 0,
    "vote_average.desc": (m) => m.vote_average ?? 0,
    "primary_release_date.desc": (m) => m.release_date ?? "",
  }[sort];
  if (key) {
    matches.sort((a, b) => (key(a) < key(b) ? 1 : key(a) > key(b) ? -1 : a.id - b.id));
  }
  return paginate(matches, q.get("page"));
}

function search(q) {
  const needle = normalize(q.get("query"));
  const year = q.get("primary_release_year");
  const matches = [...movies.values()]
    .filter(
      (movie) =>
        needle !== "" &&
        (normalize(movie.title).includes(needle) ||
          normalize(movie.original_title).includes(needle)) &&
        (!year || (movie.release_date ?? "").startsWith(year)),
    )
    .sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0));
  return paginate(matches, q.get("page"));
}

function route(pathname, q) {
  if (pathname === "/search/movie") {
    return { name: "search", body: () => search(q) };
  }
  if (pathname === "/discover/movie") {
    return { name: "discover", body: () => discover(q) };
  }
  if (pathname === "/watch/providers/movie") {
    // As TMDB does: only the services of the requested country.
    const region = q.get("watch_region") ?? "IT";
    return {
      name: "providers",
      body: () => ({
        ...providers,
        results: providers.results.filter((p) => region in (p.display_priorities ?? {})),
      }),
    };
  }
  if (pathname === "/genre/movie/list") {
    return { name: "genres", body: () => genres };
  }
  const offers = pathname.match(/^\/movie\/(\d+)\/watch\/providers$/);
  if (offers) {
    return { name: "watch-providers", body: () => watch.get(Number(offers[1])) ?? null };
  }
  const details = pathname.match(/^\/movie\/(\d+)$/);
  if (details) {
    return { name: "details", body: () => movies.get(Number(details[1])) ?? null };
  }
  return null;
}

function send(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json;charset=utf-8" });
  res.end(JSON.stringify(body));
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString("utf8");
  return text ? JSON.parse(text) : {};
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  const { pathname } = url;

  if (pathname === "/__health") {
    return send(res, 200, { ok: true, movies: movies.size });
  }
  if (pathname === "/__control" && req.method === "POST") {
    const body = await readBody(req);
    if (body.reset) {
      failures = [];
      delayMs = 0;
    }
    if (body.fail) {
      failures.push({
        fail: body.fail,
        status: body.status ?? 503,
        times: body.times ?? Number.POSITIVE_INFINITY,
      });
    }
    if (typeof body.delayMs === "number") {
      delayMs = body.delayMs;
    }
    return send(res, 200, { failures, delayMs });
  }

  const found = req.method === "GET" ? route(pathname, url.searchParams) : null;
  if (!found) {
    console.log(`404 ${req.method} ${pathname} (not implemented)`);
    return send(res, 404, NOT_FOUND);
  }

  // The real API answers 401 without a bearer token: a client that forgets it must fail here too.
  if (!/^Bearer \S+/.test(req.headers.authorization ?? "")) {
    console.log(`401 ${pathname} (no bearer token)`);
    return send(res, 401, {
      success: false,
      status_code: 7,
      status_message: "Invalid API key: You must be granted a valid key.",
    });
  }

  if (delayMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  const failure = failures.find((f) => f.times > 0 && (f.fail === found.name || f.fail === "all"));
  if (failure) {
    failure.times -= 1;
    console.log(`${failure.status} ${pathname} (scheduled failure)`);
    return send(res, failure.status, {
      success: false,
      status_code: 0,
      status_message: "Scheduled failure",
    });
  }

  const body = found.body();
  console.log(`${body === null ? 404 : 200} ${pathname}${url.search ? ` ${url.search}` : ""}`);
  return body === null ? send(res, 404, NOT_FOUND) : send(res, 200, body);
});

server.listen(PORT, () => console.log(`fake-tmdb listening on :${PORT} (${movies.size} films)`));
