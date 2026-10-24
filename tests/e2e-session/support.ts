import { execSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const PASSWORD = "password-locale";

/** The group every scenario seeds, and the address of one of its pages. */
export const GROUP_SLUG = "cinema-del-venerdi";
export const inGroup = (path = "/") => `/g/${GROUP_SLUG}${path === "/" ? "" : path}`;
export const SECOND_GROUP_SLUG = "cineforum-del-martedi";

export const authFile = (username: string) => `tests/local/.auth/${username}.json`;

/** Wipes the local database and loads a scenario, like `pnpm local:seed`. */
export function reseed(
  scenario: "empty" | "group" | "full" | "theme" | "wheel" | "multi",
  now?: Date,
) {
  const at = now ? ` --now=${now.toISOString()}` : "";
  execSync(`node tests/local/with-env.mjs tsx tests/local/seed.ts --scenario=${scenario}${at}`, {
    stdio: "inherit",
  });
}

const GROUP_PROVIDER_IDS = [8, 119, 337, 531];

/** Films of the recorded dataset that are on the group's services, in a stable order. */
export function groupFilms(count: number): { id: number; title: string }[] {
  const dir = join("tests", "local", "tmdb-dataset");
  const films: { id: number; title: string }[] = [];
  for (const file of readdirSync(join(dir, "movies"))) {
    const movie = JSON.parse(readFileSync(join(dir, "movies", file), "utf8"));
    const offers = JSON.parse(readFileSync(join(dir, "watch", file), "utf8")).results.IT;
    const onGroupServices = (offers.flatrate ?? []).some((p: { provider_id: number }) =>
      GROUP_PROVIDER_IDS.includes(p.provider_id),
    );
    const released = movie.release_date && new Date(movie.release_date) <= new Date();
    // Plain titles, so a search for the title finds the film and the page shows it unchanged.
    if (onGroupServices && released && movie.runtime > 40 && /^[\w ]+$/.test(movie.title)) {
      films.push({ id: movie.id, title: movie.title });
    }
  }
  return films.sort((a, b) => a.id - b.id).slice(0, count);
}
