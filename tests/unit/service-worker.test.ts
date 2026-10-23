import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";

const SOURCE = readFileSync(path.resolve(import.meta.dirname, "../../public/sw.js"), "utf8");
const ORIGIN = "https://movies.example.com";

type Listener = (event: unknown) => void;

/** Runs the real sw.js against an in-memory cache and a fake network. */
function loadWorker(initialCaches: Record<string, string[]> = {}, hostname = "movies.example.com") {
  const listeners: Record<string, Listener> = {};
  const stores = new Map<string, Map<string, Response>>();
  for (const [name, urls] of Object.entries(initialCaches)) {
    stores.set(name, new Map(urls.map((url) => [url, new Response("old")])));
  }
  const networkCalls: string[] = [];
  let claimed = false;

  const openCache = (name: string) => {
    const store = stores.get(name) ?? new Map<string, Response>();
    stores.set(name, store);
    return {
      match: async (request: Request) => store.get(request.url)?.clone(),
      put: async (request: Request, response: Response) => {
        store.set(request.url, response);
      },
      keys: async () => [...store.keys()].map((url) => new Request(url)),
      delete: async (request: Request) => store.delete(request.url),
    };
  };

  const context = {
    self: {
      location: { origin: ORIGIN, hostname },
      skipWaiting: () => undefined,
      clients: {
        claim: async () => {
          claimed = true;
        },
      },
      addEventListener: (type: string, listener: Listener) => {
        listeners[type] = listener;
      },
    },
    caches: {
      open: async (name: string) => openCache(name),
      keys: async () => [...stores.keys()],
      delete: async (name: string) => stores.delete(name),
    },
    fetch: async (request: Request) => {
      const pathname = new URL(request.url).pathname;
      networkCalls.push(pathname);
      return pathname.includes("missing")
        ? new Response("not found", { status: 404 })
        : new Response(`network:${pathname}`);
    },
    URL,
  };
  vm.runInNewContext(SOURCE, context);

  async function request(url: string, method = "GET") {
    let answer: Promise<Response> | undefined;
    listeners.fetch({
      request: new Request(url, { method }),
      respondWith: (value: Promise<Response>) => {
        answer = value;
      },
    });
    return answer === undefined ? undefined : await answer;
  }

  async function activate() {
    let done: Promise<unknown> = Promise.resolve();
    listeners.activate({
      waitUntil: (promise: Promise<unknown>) => {
        done = promise;
      },
    });
    await done;
  }

  return { request, activate, stores, networkCalls, isClaimed: () => claimed };
}

describe("service worker", () => {
  it("leaves pages, API calls and icons alone: they always go to the network", async () => {
    const worker = loadWorker();
    for (const pathname of [
      "/",
      "/catalog",
      "/watchlist",
      "/api/me",
      "/api/watchlist",
      "/icons/192",
      "/sw.js",
      "/manifest.webmanifest",
    ]) {
      expect(await worker.request(`${ORIGIN}${pathname}`), pathname).toBeUndefined();
    }
    expect(worker.stores.size).toBe(0);
  });

  it("ignores anything that is not a same-origin GET", async () => {
    const worker = loadWorker();
    expect(await worker.request(`${ORIGIN}/_next/static/chunks/a.js`, "POST")).toBeUndefined();
    expect(await worker.request("https://image.tmdb.org/_next/static/chunks/a.js")).toBeUndefined();
  });

  it("serves the build's static files from the cache after the first request", async () => {
    const worker = loadWorker();
    const url = `${ORIGIN}/_next/static/chunks/app-3f9a1c.js`;
    expect(await (await worker.request(url))?.text()).toBe(
      "network:/_next/static/chunks/app-3f9a1c.js",
    );
    expect(await (await worker.request(url))?.text()).toBe(
      "network:/_next/static/chunks/app-3f9a1c.js",
    );
    expect(worker.networkCalls).toHaveLength(1);
  });

  it("caches nothing on localhost, where file names are not hashed", async () => {
    const worker = loadWorker({}, "localhost");
    expect(await worker.request(`${ORIGIN}/_next/static/chunks/app.js`)).toBeUndefined();
    expect(worker.stores.size).toBe(0);
  });

  it("does not remember a failed response", async () => {
    const worker = loadWorker();
    const url = `${ORIGIN}/_next/static/chunks/missing.js`;
    expect((await worker.request(url))?.status).toBe(404);
    expect((await worker.request(url))?.status).toBe(404);
    expect(worker.networkCalls).toHaveLength(2);
    expect([...worker.stores.values()].every((store) => store.size === 0)).toBe(true);
  });

  it("keeps the cache from growing for ever", async () => {
    const worker = loadWorker();
    for (let i = 0; i < 200; i++) {
      await worker.request(`${ORIGIN}/_next/static/chunks/c${i}.js`);
    }
    const cache = [...worker.stores.values()][0];
    expect(cache.size).toBe(150);
    expect(cache.has(`${ORIGIN}/_next/static/chunks/c199.js`)).toBe(true);
    expect(cache.has(`${ORIGIN}/_next/static/chunks/c0.js`)).toBe(false);
  });

  it("deletes the caches of older versions when it activates", async () => {
    const worker = loadWorker({
      "movie-night-static-v1": [`${ORIGIN}/icons/192`],
      "something-else": [],
    });
    await worker.activate();
    expect([...worker.stores.keys()]).toEqual([]);
    expect(worker.isClaimed()).toBe(true);
  });

  it("keeps the current cache when it activates", async () => {
    const worker = loadWorker({ "movie-night-static-v3": [`${ORIGIN}/_next/static/a.js`] });
    await worker.activate();
    expect([...worker.stores.keys()]).toEqual(["movie-night-static-v3"]);
  });
});
