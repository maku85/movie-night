import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// The cards embed a client button that calls server actions; the actions and the router are the
// boundary with the server and are not what these tests are about.
vi.mock("@/app/(app)/g/[slug]/watchlist/actions", () => ({
  addToWatchlistAction: vi.fn(),
  removeFromWatchlistAction: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import { GroupProvider } from "@/components/layout/group-context";
import { AvailabilityStatus } from "@/components/movies/availability-status";
import { ActiveFilters, CatalogFilters } from "@/components/movies/catalog-filters";
import { MovieCard } from "@/components/movies/movie-card";
import { MoviePoster } from "@/components/movies/movie-poster";
import { OtherServices, otherServiceNames } from "@/components/movies/other-services";
import { Pagination } from "@/components/movies/pagination";
import { Plot } from "@/components/movies/plot";
import { ProviderBadges, purchaseLabel } from "@/components/movies/provider-badges";
import { TmdbAttribution } from "@/components/movies/tmdb-attribution";
import { showsTmdbData } from "@/components/movies/tmdb-footer";
import { WatchlistRow } from "@/components/movies/watchlist-row";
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
  fallbackOverview: null,
  directors: [],
  cast: [],
  releaseDate: "2014-11-04",
  posterPath: "/poster.jpg",
  backdropPath: null,
  genreIds: [],
  originalLanguage: "en",
  voteAverage: 8.5,
  voteCount: 39000,
  runtimeMinutes: 169,
  movieId: "m1",
  availability: "ELIGIBLE",
  offers: [{ providerId: 8, monetizationType: "flatrate" }],
  proposers: [],
  hiddenProposers: 0,
  ...overrides,
});

const html = (node: React.ReactElement) =>
  renderToStaticMarkup(<GroupProvider slug="beta">{node}</GroupProvider>);

describe("MovieCard", () => {
  it("shows year, runtime and the TMDB vote, and leaves out what is unknown", () => {
    const full = html(<MovieCard item={item()} directory={directory} viewerProfileId="me" />);
    expect(full).toContain("2014 · 2 h 49 min");
    expect(full).toContain("Voto TMDB");
    expect(full).toContain("8,5");

    const bare = html(
      <MovieCard
        item={item({ runtimeMinutes: null, voteAverage: null })}
        directory={directory}
        viewerProfileId="me"
      />,
    );
    expect(bare).toContain("2014<");
    expect(bare).not.toContain("Voto TMDB");
  });

  it("carries the plot for the list view and one link for the whole card", () => {
    const out = html(
      <MovieCard
        item={item({ overview: "Un gruppo di esploratori attraversa un cunicolo." })}
        directory={directory}
        viewerProfileId="me"
      />,
    );
    expect(out).toContain("Un gruppo di esploratori attraversa un cunicolo.");
    // Hidden in the grid, shown by the list view's data attribute.
    expect(out).toMatch(/hidden[^"]*group-data-\[catalog-view=list\]\/catalog:block/);
    expect(out.match(/<a /g)).toHaveLength(1);
    expect(out).toContain("after:inset-0");
    expect(
      html(<MovieCard item={item({ overview: "" })} directory={directory} viewerProfileId="me" />),
    ).toContain("Trama non disponibile.");
  });

  it("lists the director and the main cast for the list view, and leaves them out when unknown", () => {
    const out = html(
      <MovieCard
        item={item({
          directors: ["Christopher Nolan"],
          cast: ["Matthew McConaughey", "Anne Hathaway", "Jessica Chastain"],
        })}
        directory={directory}
        viewerProfileId="me"
      />,
    );
    expect(out).toContain("Christopher Nolan");
    expect(out).toContain("Matthew McConaughey, Anne Hathaway e Jessica Chastain");
    expect(out).toContain("Regia");
    expect(out).toContain("Cast principale");

    const bare = html(<MovieCard item={item()} directory={directory} viewerProfileId="me" />);
    expect(bare).not.toContain("Regia");
    expect(bare).not.toContain("Cast principale");
  });

  it("falls back to the English plot, marked as English, and then to a notice", () => {
    const english = html(
      <MovieCard
        item={item({ overview: "", fallbackOverview: "After losing their child." })}
        directory={directory}
        viewerProfileId="me"
      />,
    );
    expect(english).toContain('lang="en"');
    expect(english).toContain("After losing their child.");

    const none = html(
      <MovieCard item={item({ overview: "" })} directory={directory} viewerProfileId="me" />,
    );
    expect(none).toContain("Trama non disponibile.");
    expect(none).not.toContain('lang="en"');
  });

  it("uses a second-level heading for the title, under the page's h1", () => {
    expect(html(<MovieCard item={item()} directory={directory} viewerProfileId="me" />)).toContain(
      "<h2",
    );
  });

  it("links to the movie page and shows title, year and the providers", () => {
    const out = html(<MovieCard item={item()} directory={directory} viewerProfileId="me" />);
    expect(out).toContain('href="/g/beta/movies/157336"');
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
        <MovieCard
          item={item({ availability, offers: [] })}
          directory={directory}
          viewerProfileId="me"
        />,
      );
      expect(out).toContain(label);
      expect(out).not.toContain("Netflix");
    }
  });

  it("offers a bookmark whose label names the action on an eligible movie", () => {
    const out = html(<MovieCard item={item()} directory={directory} viewerProfileId="me" />);
    expect(out).toContain('aria-label="Aggiungi alla mia lista"');
    expect(out).not.toContain("aria-pressed");
  });

  it("shows who proposed it, and offers removal when the viewer is one of them", () => {
    const proposers = [
      { profileId: "me", displayName: "Paolo" },
      { profileId: "m", displayName: "Marco" },
    ];
    const out = html(
      <MovieCard item={item({ proposers })} directory={directory} viewerProfileId="me" />,
    );
    expect(out).toContain("Proposto da te e Marco");
    expect(out).toContain('aria-label="Rimuovi dalla mia lista"');
  });

  it("counts the proposers an anonymous group does not name", () => {
    const out = html(
      <MovieCard item={item({ hiddenProposers: 2 })} directory={directory} viewerProfileId="me" />,
    );
    expect(out).toContain("Proposto da 2 membri");
    expect(out).toContain("2 membri");
  });

  it("does not offer to propose a movie that cannot be drawn", () => {
    for (const availability of ["NOT_AVAILABLE", "UNKNOWN", "WATCHED", "ACTIVE"] as const) {
      const out = html(
        <MovieCard
          item={item({ availability, offers: [] })}
          directory={directory}
          viewerProfileId="me"
        />,
      );
      expect(out, availability).not.toContain("aria-pressed");
    }
  });

  it("still lets the viewer withdraw a proposal that stopped being eligible", () => {
    const proposers = [{ profileId: "me", displayName: "Paolo" }];
    const out = html(
      <MovieCard
        item={item({ availability: "NOT_AVAILABLE", offers: [], proposers })}
        directory={directory}
        viewerProfileId="me"
      />,
    );
    expect(out).toContain('aria-label="Rimuovi dalla mia lista"');
    expect(out).toContain("Non disponibile sui tuoi servizi");
  });

  it("copes with a missing poster and a missing date", () => {
    const out = html(
      <MovieCard
        item={item({ posterPath: null, releaseDate: null })}
        directory={directory}
        viewerProfileId="me"
      />,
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

  it("labels a service that only rents or sells, and leaves the others alone", () => {
    const out = html(
      <ProviderBadges
        offers={[
          { providerId: 8, monetizationType: "flatrate" },
          { providerId: 8, monetizationType: "rent" },
          { providerId: 29, monetizationType: "rent" },
          { providerId: 119, monetizationType: "buy" },
          { providerId: 10, monetizationType: "rent" },
          { providerId: 10, monetizationType: "buy" },
        ]}
        directory={directory}
      />,
    );
    expect(out.match(/Noleggio o acquisto/g)).toHaveLength(1);
    expect(out.match(/>Noleggio</g)).toHaveLength(1);
    expect(out.match(/>Acquisto</g)).toHaveLength(1);
    // Netflix is also a subscription service here: no label on it.
    expect(out.match(/text-meta/g)).toHaveLength(3);
  });

  it("purchaseLabel is null whenever the service also streams the movie", () => {
    for (const type of ["flatrate", "ads", "free"] as const) {
      expect(
        purchaseLabel(
          [
            { providerId: 8, monetizationType: "rent" },
            { providerId: 8, monetizationType: type },
          ],
          8,
        ),
      ).toBeNull();
    }
    expect(purchaseLabel([], 8)).toBeNull();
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
    expect(out).toContain('href="/g/beta/catalog?q=dune&amp;genre=878&amp;year=2021"');
    expect(out).toContain('href="/g/beta/catalog?q=dune&amp;genre=878&amp;year=2021&amp;page=3"');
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
      <CatalogFilters
        action="/g/beta/catalog"
        query={{ q: "dune", genre: 878, year: 2021, page: 1 }}
        genres={genres}
      />,
    );
    expect(out).toContain('method="get"');
    expect(out).toContain('action="/g/beta/catalog"');
    expect(out).toContain('value="dune"');
    expect(out).toContain("Fantascienza");
  });

  it("always shows the search field and the filters, with no button to hide them", () => {
    const out = html(
      <CatalogFilters
        action="/g/beta/catalog"
        query={{ q: "dune", genre: 878, year: 2021, page: 1 }}
        genres={genres}
      />,
    );
    expect(out).not.toContain("<details");
    expect(out).not.toContain("<summary");
    expect(out).not.toContain("attivi");
    for (const name of ["q", "genre", "year", "sort"]) {
      expect(out).toContain(`name="${name}"`);
    }
  });

  it("offers sort, minimum vote, maximum runtime and original language", () => {
    const out = html(
      <CatalogFilters
        action="/g/beta/catalog"
        query={{ page: 1, sort: "rating", minRating: 7, maxRuntime: 120, language: "it" }}
        genres={genres}
      />,
    );
    for (const name of ["sort", "minRating", "maxRuntime", "language"]) {
      expect(out).toContain(`name="${name}"`);
    }
    expect(out).toContain("Meglio valutati");
    expect(out).toContain("Giapponese");
    expect(out).toMatch(/<option value="7" selected="">7 o più/);
  });

  it("serves a list: no text search, its own order first, and the open list kept in the form", () => {
    const out = html(
      <CatalogFilters
        list
        action="/g/beta/watchlist"
        query={{ page: 1 }}
        genres={genres}
        extra={{ view: "shared" }}
      />,
    );
    expect(out).not.toContain('name="q"');
    expect(out).toContain('<input type="hidden" name="view" value="shared"');
    expect(out).toContain("Ordine della lista");
    expect(out).not.toContain("Più popolari");
    expect(out).toContain("Applica i filtri");
  });

  it("leaves out the genre list when TMDB could not provide it", () => {
    const out = html(<CatalogFilters action="/g/beta/catalog" query={{ page: 1 }} genres={[]} />);
    expect(out).not.toContain('name="genre"');
  });
});

describe("ActiveFilters", () => {
  const genres = [{ id: 878, name: "Fantascienza" }];

  it("renders nothing without filters", () => {
    expect(html(<ActiveFilters query={{ page: 1 }} genres={genres} />)).toBe("");
  });

  it("gives each filter a link that drops just that filter and goes back to page 1", () => {
    const out = html(
      <ActiveFilters query={{ q: "dune", genre: 878, year: 2021, page: 3 }} genres={genres} />,
    );
    expect(out).toContain("Fantascienza");
    expect(out).toContain('href="/g/beta/catalog?genre=878&amp;year=2021"');
    expect(out).toContain('href="/g/beta/catalog?q=dune&amp;year=2021"');
    expect(out).toContain('href="/g/beta/catalog?q=dune&amp;genre=878"');
    expect(out).toContain('href="/g/beta/catalog"');
    expect(out).toContain("Azzera tutto");
  });

  it("builds the links for another page, keeping the open list", () => {
    const out = html(
      <ActiveFilters
        query={{ page: 1, genre: 878, year: 2021 }}
        genres={genres}
        path="/watchlist"
        extra={{ view: "shared" }}
      />,
    );
    expect(out).toContain('href="/g/beta/watchlist?view=shared&amp;year=2021"');
    expect(out).toContain('href="/g/beta/watchlist?view=shared"');
    expect(out).not.toContain("/catalog");
  });

  it("shows a chip for each new filter, and none for the default sort", () => {
    const out = html(
      <ActiveFilters
        query={{ page: 1, sort: "newest", minRating: 7, maxRuntime: 120, language: "it" }}
        genres={genres}
      />,
    );
    expect(out).toContain("Più recenti");
    expect(out).toContain("Voto 7+");
    expect(out).toContain("Fino a 120 min");
    expect(out).toContain("Italiano");
    expect(out).toContain('href="/g/beta/catalog?minRating=7&amp;maxRuntime=120&amp;language=it"');
    expect(html(<ActiveFilters query={{ page: 1, sort: "popular" }} genres={genres} />)).toBe("");
  });

  it("does not offer to clear everything when a single filter is active", () => {
    const out = html(<ActiveFilters query={{ year: 2021, page: 1 }} genres={genres} />);
    expect(out).not.toContain("Azzera tutto");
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

describe("showsTmdbData", () => {
  it.each([
    "/",
    "/catalog",
    "/catalog/swipe",
    "/watchlist",
    "/history",
    "/stats",
    "/members/0b1e8f9a-4c2d-4e5f-8a6b-7c8d9e0f1a2b",
    "/movies/687163",
    "/admin/providers",
    "/admin/selections",
  ])("credits TMDB on %s", (path) => expect(showsTmdbData(path)).toBe(true));

  it.each([
    "/profile",
    "/members",
    "/admin",
    "/admin/members",
    "/admin/invitations",
    "/admin/settings",
    "/admin/audit",
  ])("stays off %s", (path) => expect(showsTmdbData(path)).toBe(false));
});

describe("WatchlistRow", () => {
  const movie = {
    id: "m1",
    tmdbId: 157336,
    title: "Interstellar",
    originalTitle: "Interstellar",
    overview: "",
    releaseDate: "2014-11-04",
    runtimeMinutes: 169,
    posterPath: "/poster.jpg",
    backdropPath: null,
    genres: [],
    extras: null,
    metadataUpdatedAt: new Date(),
    createdAt: new Date(),
  };
  const candidate = (overrides = {}) => ({
    movie,
    availability: "ELIGIBLE" as const,
    offers: [{ providerId: 8, monetizationType: "flatrate" as const }],
    proposers: [
      { profileId: "a", displayName: "Anna" },
      { profileId: "m", displayName: "Marco" },
    ],
    hiddenProposers: 0,
    weight: 2,
    ...overrides,
  });

  it("shows the weight of a candidate and who proposed it", () => {
    const out = html(
      <WatchlistRow item={candidate()} directory={directory} viewerProfileId="x" memberCount={5} />,
    );
    expect(out).toContain("Interstellar");
    expect(out).toContain("Anna e Marco");
    expect(out).toContain("2 proposte su 5");
    expect(out.match(/size-2 rounded-full/g)).toHaveLength(5);
    expect(out).not.toContain("Proposto da");
    expect(out).toContain('href="/g/beta/movies/157336"');
  });

  it("keeps the weight when the proposers are anonymous", () => {
    const out = html(
      <WatchlistRow
        item={candidate({ proposers: [], hiddenProposers: 2 })}
        directory={directory}
        viewerProfileId="x"
        memberCount={5}
      />,
    );
    expect(out).toContain("2 membri");
    expect(out).toContain("2 proposte su 5");
    expect(out).not.toContain("Anna");
  });

  it("omits the weight for plain list items", () => {
    const { weight: _weight, ...plain } = candidate();
    const out = html(
      <WatchlistRow item={plain} directory={directory} viewerProfileId="x" memberCount={5} />,
    );
    expect(out).not.toContain("proposte su");
  });

  it("offers removal only on the viewer's own proposals", () => {
    const mine = html(
      <WatchlistRow item={candidate()} directory={directory} viewerProfileId="a" memberCount={3} />,
    );
    expect(mine).toContain('aria-label="Rimuovi dalla mia lista"');
    const others = html(
      <WatchlistRow item={candidate()} directory={directory} viewerProfileId="x" memberCount={3} />,
    );
    expect(others).not.toContain("<button");
  });

  it("explains why an excluded proposal cannot be drawn", () => {
    const out = html(
      <WatchlistRow
        item={candidate({ availability: "ACTIVE", offers: [] })}
        directory={directory}
        viewerProfileId="x"
        memberCount={3}
      />,
    );
    expect(out).toContain("Film della settimana");
    expect(out).not.toContain("Aggiungi alla mia lista");
  });
});

describe("WatchlistRow heading level", () => {
  it("uses h2 on its own and h3 inside a section with an h2", () => {
    const movie = {
      id: "m1",
      tmdbId: 1,
      title: "Dune",
      originalTitle: "Dune",
      overview: "",
      releaseDate: null,
      runtimeMinutes: null,
      posterPath: null,
      backdropPath: null,
      genres: [],
      extras: null,
      metadataUpdatedAt: new Date(),
      createdAt: new Date(),
    };
    const item = {
      movie,
      availability: "NOT_AVAILABLE" as const,
      offers: [],
      proposers: [],
      hiddenProposers: 0,
    };
    expect(
      html(<WatchlistRow item={item} directory={directory} viewerProfileId="x" memberCount={3} />),
    ).toContain("<h2");
    const nested = html(
      <WatchlistRow
        item={item}
        directory={directory}
        viewerProfileId="x"
        memberCount={3}
        headingLevel={3}
      />,
    );
    expect(nested).toContain("<h3");
    expect(nested).not.toContain("<h2");
  });
});

describe("OtherServices", () => {
  const dir: ProviderDirectory = new Map([
    [8, { name: "Netflix", logoPath: null }],
    [9, { name: "Prime Video", logoPath: null }],
    [119, { name: "Prime Video", logoPath: null }],
    [10, { name: "Amazon Video", logoPath: null }],
  ]);
  const offers = [
    { providerId: 8, monetizationType: "flatrate" as const },
    { providerId: 9, monetizationType: "flatrate" as const },
    { providerId: 119, monetizationType: "flatrate" as const },
    { providerId: 10, monetizationType: "rent" as const },
  ];

  it("leaves out the group's own services, rentals the group excluded, and repeated names", () => {
    expect(otherServiceNames(offers, [8], ["flatrate"], dir)).toEqual(["Prime Video"]);
  });

  it("keeps rentals when the group allows them", () => {
    expect(otherServiceNames(offers, [8], ["flatrate", "rent", "buy"], dir)).toEqual([
      "Amazon Video",
      "Prime Video",
    ]);
  });

  it("renders plain text in a disclosure, and nothing when there is nothing to show", () => {
    const out = renderToStaticMarkup(<OtherServices names={["Prime Video", "Tubi"]} />);
    expect(out).toContain("<details");
    expect(out).toContain("Altri servizi (2)");
    expect(out).toContain("Prime Video, Tubi");
    expect(out).not.toContain("rounded-full");
    expect(renderToStaticMarkup(<OtherServices names={[]} />)).toBe("");
  });
});

describe("MoviePoster without a poster", () => {
  it("prints the title in the placeholder, except in the small frame", () => {
    const big = html(<MoviePoster path={null} title="Avatar Aang" />);
    expect(big).toContain("Avatar Aang");
    expect(big).toContain('aria-label="Locandina non disponibile per Avatar Aang"');
    const small = html(<MoviePoster path={null} title="Avatar Aang" size="w154" decorative />);
    expect(small).not.toContain("Avatar Aang");
  });

  it("hides the printed title from assistive technology when the title is beside it", () => {
    const out = html(<MoviePoster path={null} title="Avatar Aang" decorative />);
    expect(out).toContain('aria-hidden="true"');
    expect(out).not.toContain("role=");
  });
});

describe("Plot", () => {
  it("shows the Italian plot as it is", () => {
    const out = html(<Plot overview="Una trama." fallback="A plot." />);
    expect(out).toContain("Una trama.");
    expect(out).not.toContain("A plot.");
    expect(out).not.toContain("inglese");
  });

  it("shows the English plot with a note and the right language", () => {
    const out = html(<Plot overview="" fallback="A plot." />);
    expect(out).toContain("Trama in inglese");
    expect(out).toMatch(/lang="en"[\s\S]*A plot\./);
  });

  it("says when there is no plot at all", () => {
    expect(html(<Plot overview="" fallback={null} />)).toContain("Trama non disponibile.");
  });
});
