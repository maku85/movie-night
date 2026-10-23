import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AvailabilityStatus } from "@/components/movies/availability-status";
import { CatalogFilters } from "@/components/movies/catalog-filters";
import { MovieCard } from "@/components/movies/movie-card";
import { Pagination } from "@/components/movies/pagination";
import { ProviderBadges } from "@/components/movies/provider-badges";
import { TmdbAttribution } from "@/components/movies/tmdb-attribution";
import type { CatalogItem } from "@/services/catalog-service";
import type { ProviderDirectory } from "@/services/provider-service";

const directory: ProviderDirectory = new Map([
  [8, { name: "Netflix", logoPath: "/netflix.jpg" }],
  [29, { name: "Sky Go", logoPath: null }],
]);

const item = (overrides: Partial<CatalogItem> = {}): CatalogItem => ({
  tmdbId: 157336,
  title: "Interstellar",
  originalTitle: "Interstellar",
  overview: "",
  releaseDate: "2014-11-04",
  posterPath: "/poster.jpg",
  backdropPath: null,
  genreIds: [],
  movieId: "m1",
  availability: "ELIGIBLE",
  offers: [{ providerId: 8, monetizationType: "flatrate" }],
  ...overrides,
});

const html = (node: React.ReactElement) => renderToStaticMarkup(node);

describe("MovieCard", () => {
  it("uses a second-level heading for the title, under the page's h1", () => {
    expect(html(<MovieCard item={item()} directory={directory} />)).toContain("<h2");
  });

  it("links to the movie page and shows title, year and the providers", () => {
    const out = html(<MovieCard item={item()} directory={directory} />);
    expect(out).toContain('href="/movies/157336"');
    expect(out).toContain("Interstellar");
    expect(out).toContain("2014");
    expect(out).toContain("https://image.tmdb.org/t/p/w342/poster.jpg");
    expect(out).toContain("Netflix");
  });

  it("explains why a movie cannot be picked instead of showing providers", () => {
    const cases: [CatalogItem["availability"], string][] = [
      ["NOT_AVAILABLE", "Non disponibile sui tuoi servizi"],
      ["UNKNOWN", "Disponibilità non verificabile"],
      ["WATCHED", "Già visto dal gruppo"],
      ["ACTIVE", "Film della settimana"],
    ];
    for (const [availability, label] of cases) {
      const out = html(
        <MovieCard item={item({ availability, offers: [] })} directory={directory} />,
      );
      expect(out).toContain(label);
      expect(out).not.toContain("Netflix");
    }
  });

  it("copes with a missing poster and a missing date", () => {
    const out = html(
      <MovieCard item={item({ posterPath: null, releaseDate: null })} directory={directory} />,
    );
    expect(out).not.toContain("/w342/");
    expect(out).toContain("Interstellar");
  });
});

describe("ProviderBadges", () => {
  it("names each provider for screen readers and falls back to text without a logo", () => {
    const out = html(
      <ProviderBadges
        offers={[
          { providerId: 8, monetizationType: "flatrate" },
          { providerId: 8, monetizationType: "rent" },
          { providerId: 29, monetizationType: "flatrate" },
        ]}
        directory={directory}
      />,
    );
    expect(out.match(/Netflix/g)?.length).toBeGreaterThanOrEqual(1);
    expect(out.match(/<li/g)).toHaveLength(2);
    expect(out).toContain("Sky Go");
    expect(out).toContain("sr-only");
  });

  it("renders nothing without offers", () => {
    expect(html(<ProviderBadges offers={[]} directory={directory} />)).toBe("");
  });
});

describe("AvailabilityStatus", () => {
  it("renders the label", () => {
    expect(html(<AvailabilityStatus availability="UNKNOWN" />)).toContain(
      "Disponibilità non verificabile",
    );
  });
});

describe("Pagination", () => {
  it("keeps the filters in the links", () => {
    const out = html(
      <Pagination query={{ q: "dune", genre: 878, year: 2021, page: 2 }} page={2} totalPages={5} />,
    );
    expect(out).toContain("Pagina 2 di 5");
    expect(out).toContain('href="/catalog?q=dune&amp;genre=878&amp;year=2021"');
    expect(out).toContain('href="/catalog?q=dune&amp;genre=878&amp;year=2021&amp;page=3"');
  });

  it("has no previous link on the first page and no next on the last", () => {
    expect(html(<Pagination query={{ page: 1 }} page={1} totalPages={3} />)).not.toContain(
      "Precedente",
    );
    expect(html(<Pagination query={{ page: 3 }} page={3} totalPages={3} />)).not.toContain(
      "Successiva",
    );
  });

  it("is hidden when there is a single page", () => {
    expect(html(<Pagination query={{ page: 1 }} page={1} totalPages={1} />)).toBe("");
  });
});

describe("CatalogFilters", () => {
  const genres = [{ id: 878, name: "Fantascienza" }];

  it("is a labelled GET form pre-filled from the URL", () => {
    const out = html(
      <CatalogFilters query={{ q: "dune", genre: 878, year: 2021, page: 1 }} genres={genres} />,
    );
    expect(out).toContain('method="get"');
    expect(out).toContain('action="/catalog"');
    expect(out).toContain('value="dune"');
    expect(out).toContain("Fantascienza");
    expect(out).toContain("Azzera");
  });

  it("leaves out the genre list when TMDB could not provide it, and the reset link when unfiltered", () => {
    const out = html(<CatalogFilters query={{ page: 1 }} genres={[]} />);
    expect(out).not.toContain('name="genre"');
    expect(out).not.toContain("Azzera");
  });
});

describe("TmdbAttribution", () => {
  it("carries the notice TMDB requires and credits JustWatch", () => {
    const out = html(<TmdbAttribution />);
    expect(out).toContain(
      "This product uses the TMDB API but is not endorsed or certified by TMDB.",
    );
    expect(out).toContain("JustWatch");
    expect(out).toContain("https://www.themoviedb.org");
  });
});
