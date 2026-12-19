// @vitest-environment jsdom
import axe from "axe-core";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/(app)/g/[slug]/watchlist/actions", () => ({
  addToWatchlistAction: vi.fn(),
  removeFromWatchlistAction: vi.fn(),
}));
vi.mock("@/app/(app)/g/[slug]/catalog/swipe/actions", () => ({
  likeAction: vi.fn(),
  dismissAction: vi.fn(),
  restoreAction: vi.fn(),
  loadDeckAction: vi.fn(),
}));
vi.mock("@/app/(app)/groups/actions", () => ({ leaveGroupAction: vi.fn() }));
vi.mock("@/app/(app)/groups/new/actions", () => ({ createGroupAction: vi.fn() }));
vi.mock("@/app/(app)/profile/actions", () => ({ updateDisplayNameAction: vi.fn() }));
vi.mock("@/app/(app)/g/[slug]/attendance/actions", () => ({ setAttendanceAction: vi.fn() }));
vi.mock("@/app/(app)/g/[slug]/ratings/actions", () => ({ setRatingAction: vi.fn() }));
const pathname = vi.hoisted(() => ({ current: "/g/beta/catalog" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), back: vi.fn(), push: vi.fn() }),
  usePathname: () => pathname.current,
}));

import { CalendarClock, Clapperboard, ShieldCheck, Users } from "lucide-react";
import { DismissedList } from "@/app/(app)/g/[slug]/catalog/swipe/dismissed-list";
import { LeaveGroupButton } from "@/app/(app)/groups/leave-group-button";
import { NewGroupForm } from "@/app/(app)/groups/new/new-group-form";
import { AvatarForm } from "@/app/(app)/profile/avatar-form";
import { ProfileForm } from "@/app/(app)/profile/profile-form";
import AuthError from "@/app/(auth)/error";
import {
  AdminAction,
  AdminCheckbox,
  AdminInput,
  AdminSegmented,
  AdminSelect,
  AdminSwitch,
  AdminTextarea,
} from "@/components/admin/admin-controls";
import { AdminNav } from "@/components/admin/admin-nav";
import { ActiveScreeningCard, AdminSectionList } from "@/components/admin/admin-overview";
import { DeleteGroup } from "@/components/admin/delete-group";
import { DrawPanel } from "@/components/admin/draw-panel";
import { DrawReel } from "@/components/admin/draw-reel";
import { GenreWheelSpin } from "@/components/admin/genre-wheel-spin";
import { MemberDrawControl } from "@/components/admin/member-draw-control";
import { MovieChooser } from "@/components/admin/movie-chooser";
import { ProviderPicker } from "@/components/admin/provider-picker";
import { RedrawPanel } from "@/components/admin/redraw-panel";
import { ScreeningFlow } from "@/components/admin/screening-flow";
import { ThemeForm } from "@/components/admin/theme-form";
import { ThemeGenreDraw } from "@/components/admin/theme-genre-draw";
import { ShareButton, WhatsAppLink } from "@/components/forms/share-button";
import { BackButton } from "@/components/layout/back-button";
import { BottomNav, BrandMark } from "@/components/layout/bottom-nav";
import { EmptyState } from "@/components/layout/empty-state";
import { GroupProvider } from "@/components/layout/group-context";
import { GroupSwitcher } from "@/components/layout/group-switcher";
import { InstallApp, InstallBanner } from "@/components/layout/install-app";
import { PageHeader } from "@/components/layout/page-header";
import {
  HeaderSkeleton,
  ListRowsSkeleton,
  LoadingShell,
  MovieHeroSkeleton,
} from "@/components/layout/page-skeletons";
import { AttendancePanel } from "@/components/movies/attendance-panel";
import { AvailabilityStatus } from "@/components/movies/availability-status";
import { ActiveFilters, CatalogFilters } from "@/components/movies/catalog-filters";
import { CatalogViewToggle } from "@/components/movies/catalog-view";
import { ExpandableText } from "@/components/movies/expandable-text";
import { MemberBanner } from "@/components/movies/member-banner";
import { GroupShortcuts } from "@/components/movies/members-link";
import { MovieCard } from "@/components/movies/movie-card";
import { MovieFacts } from "@/components/movies/movie-facts";
import { MovieHero } from "@/components/movies/movie-hero";
import { OtherServices } from "@/components/movies/other-services";
import { PageNav, Pagination } from "@/components/movies/pagination";
import { ProviderBadges } from "@/components/movies/provider-badges";
import { RatingPanel } from "@/components/movies/rating-panel";
import { ScreeningDateBanner } from "@/components/movies/screening-date-banner";
import { ScreeningTicket } from "@/components/movies/screening-ticket";
import { StatBars } from "@/components/movies/stat-bars";
import { SwipeDeck } from "@/components/movies/swipe-deck";
import { ThemeBanner, ThemeTag } from "@/components/movies/theme-banner";
import { TmdbAttribution } from "@/components/movies/tmdb-attribution";
import { WatchlistButton } from "@/components/movies/watchlist-button";
import { WatchlistRow } from "@/components/movies/watchlist-row";
import { WatchlistTransfer } from "@/components/movies/watchlist-transfer";
import { WeightDots } from "@/components/movies/weight-dots";
import { Button } from "@/components/ui/button";
import { AvatarStack, MemberAvatar } from "@/components/ui/member-avatar";
import { NativeSelect } from "@/components/ui/native-select";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { StatusBadge } from "@/components/ui/status-badge";
import type { CatalogItem } from "@/services/catalog-service";
import type { ProviderDirectory } from "@/services/provider-service";

const inGroupMarkup = (element: ReactElement) =>
  renderToStaticMarkup(<GroupProvider slug="beta">{element}</GroupProvider>);

// jsdom has no layout, so contrast and overflow are checked in the browser tests instead. These
// catch what the markup alone gives away: missing names, labels, alternative text, heading order.
async function violationsOf(element: ReactElement) {
  document.documentElement.lang = "it";
  document.title = "Test";
  document.body.innerHTML = `<main><h1>Pagina</h1>${inGroupMarkup(element)}</main>`;
  const result = await axe.run(document.body, {
    rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
  });
  return result.violations.map(
    (v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.html.slice(0, 90)).join(" | ")}`,
  );
}

const directory: ProviderDirectory = new Map([
  [8, { name: "Netflix", logoPath: "/netflix.jpg" }],
  [119, { name: "Amazon Prime Video", logoPath: null }],
]);
const proposers = [
  { profileId: "me", displayName: "Mauro" },
  { profileId: "a", displayName: "Anna" },
];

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
  offers: [
    { providerId: 8, monetizationType: "flatrate" },
    { providerId: 119, monetizationType: "flatrate" },
  ],
  proposers: [],
  hiddenProposers: 0,
  ...overrides,
});

const movie = {
  id: "m1",
  tmdbId: 157336,
  title: "Interstellar",
  originalTitle: "Interstellar",
  overview: "",
  fallbackOverview: null,
  directors: [],
  cast: [],
  releaseDate: "2014-11-04",
  runtimeMinutes: 169,
  posterPath: "/poster.jpg",
  backdropPath: null,
  genres: [],
  extras: null,
  metadataUpdatedAt: new Date(),
  createdAt: new Date(),
};

describe("catalog cards", () => {
  it("have accessible links, images and buttons in every state", async () => {
    const states = ["ELIGIBLE", "NOT_AVAILABLE", "UNKNOWN", "WATCHED", "ACTIVE"] as const;
    const cards = [
      ...states.map((availability, i) => (
        <MovieCard
          key={availability}
          item={item({
            availability,
            movieId: `m${i}`,
            offers: availability === "ELIGIBLE" ? item().offers : [],
          })}
          directory={directory}
          viewerProfileId="me"
        />
      )),
      <MovieCard
        key="mine"
        item={item({ proposers })}
        directory={directory}
        viewerProfileId="me"
      />,
      <MovieCard
        key="bare"
        item={item({ posterPath: null, releaseDate: null })}
        directory={directory}
        viewerProfileId="me"
      />,
    ];
    expect(await violationsOf(<ul>{cards}</ul>)).toEqual([]);
  });
});

describe("watchlist transfer", () => {
  it("has labelled buttons and a labelled file field", async () => {
    expect(await violationsOf(<WatchlistTransfer />)).toEqual([]);
  });
});

describe("watchlist rows", () => {
  it("have accessible links in every state, under an h2 or an h3", async () => {
    const build = (
      availability: "ELIGIBLE" | "NOT_AVAILABLE" | "UNKNOWN" | "ACTIVE",
      headingLevel: 2 | 3,
    ) => (
      <WatchlistRow
        key={`${availability}${headingLevel}`}
        headingLevel={headingLevel}
        memberCount={4}
        directory={directory}
        viewerProfileId="me"
        item={{
          movie: { ...movie, posterPath: availability === "UNKNOWN" ? null : "/poster.jpg" },
          availability,
          offers: availability === "ELIGIBLE" ? item().offers : [],
          proposers,
          hiddenProposers: 0,
          weight: 2,
        }}
      />
    );
    const rows = (["ELIGIBLE", "NOT_AVAILABLE", "UNKNOWN", "ACTIVE"] as const).map((a) =>
      build(a, 2),
    );
    expect(await violationsOf(<ul>{rows}</ul>)).toEqual([]);

    const nested = (["ELIGIBLE", "NOT_AVAILABLE"] as const).map((a) => build(a, 3));
    expect(
      await violationsOf(
        <section>
          <h2>Film estraibili</h2>
          <ul>{nested}</ul>
        </section>,
      ),
    ).toEqual([]);
  });
});

describe("shared building blocks", () => {
  it("have no violations", async () => {
    const page = (
      <>
        <PageHeader title="Catalogo" description="Cerca un film." />
        <CatalogFilters
          query={{ q: "dune", genre: 878, year: 2021, page: 2 }}
          genres={[{ id: 878, name: "Fantascienza" }]}
          action="/g/beta/catalog"
        />
        <CatalogFilters
          list
          query={{ page: 1, sort: "rating" }}
          genres={[{ id: 878, name: "Fantascienza" }]}
          action="/g/beta/watchlist"
          extra={{ view: "shared" }}
        />
        <ProviderBadges offers={item().offers} directory={directory} />
        <AvailabilityStatus availability="UNKNOWN" />
        <Pagination query={{ q: "dune", page: 2 }} page={2} totalPages={5} />
        <TmdbAttribution />
      </>
    );
    expect(await violationsOf(page)).toEqual([]);
  });

  it("status badges and a pending button keep their text for assistive technology", async () => {
    const page = (
      <>
        <StatusBadge tone="success" icon={Clapperboard}>
          Già visto
        </StatusBadge>
        <StatusBadge tone="warning" icon={CalendarClock}>
          Posticipata
        </StatusBadge>
        <Button pending>Accedi</Button>
        <Button size="sm" variant="outline">
          Annulla
        </Button>
      </>
    );
    expect(await violationsOf(page)).toEqual([]);
    expect(inGroupMarkup(<Button pending>Accedi</Button>)).toContain("Accedi");
  });

  it("navigation has names for every item and marks the current page", async () => {
    pathname.current = "/g/beta/catalog";
    expect(await violationsOf(<BottomNav />)).toEqual([]);
    expect(await violationsOf(<AdminNav />)).toEqual([]);
    const bar = inGroupMarkup(<BottomNav />);
    expect(bar.match(/aria-current="page"/g)).toHaveLength(1);
    expect(bar).toMatch(/aria-current="page"[^>]*>.*Catalogo/);
    expect(bar).not.toContain("Admin");

    pathname.current = "/g/beta/admin/selections";
    const admin = inGroupMarkup(<AdminNav />);
    expect(admin.match(/aria-current="page"/g)).toHaveLength(1);
    expect(admin).toMatch(/aria-current="page"[^>]*>Proiezione/);
    pathname.current = "/g/beta/catalog";
  });

  it("the top bar shows the account and, for admins only, a labelled link to the administration", async () => {
    pathname.current = "/g/beta/admin/members";
    const member = inGroupMarkup(<BottomNav account={{ name: "Anna Rossi", isAdmin: false }} />);
    expect(member).toContain("Anna Rossi");
    expect(member).not.toContain("Amministrazione");
    const adminBar = <BottomNav account={{ name: "Anna Rossi", isAdmin: true }} />;
    expect(await violationsOf(adminBar)).toEqual([]);
    expect(inGroupMarkup(adminBar).match(/aria-current="page"/g)).toHaveLength(1);
    pathname.current = "/g/beta/catalog";
  });

  it("the delete group button has a name", async () => {
    const section = (
      <DeleteGroup
        summary={{ name: "Cineforum", members: 3, screenings: 5, ratings: 9, proposals: 4 }}
      />
    );
    expect(await violationsOf(section)).toEqual([]);
    expect(inGroupMarkup(section)).toContain("Cancella il gruppo");
  });

  it("the leave button names the group it leaves", async () => {
    const button = <LeaveGroupButton slug="cineforum" groupName="Cineforum" />;
    expect(await violationsOf(button)).toEqual([]);
    expect(inGroupMarkup(button)).toContain("Esci dal gruppo");
    expect(inGroupMarkup(button)).toContain("Cineforum");
  });

  it("the new group form and the group switcher have names", async () => {
    expect(await violationsOf(<NewGroupForm />)).toEqual([]);
    const form = inGroupMarkup(<NewGroupForm />);
    expect(form).toContain('for="name"');
    expect(form).toContain("Nome del gruppo");

    const closed = <GroupSwitcher groupName="Cineforum del martedì" canCreate />;
    expect(await violationsOf(closed)).toEqual([]);
    expect(inGroupMarkup(closed)).toContain(
      'aria-label="Gruppo: Cineforum del martedì. Cambia gruppo"',
    );
  });

  it("the bar links to the pages of the group, and the profile outside it", () => {
    pathname.current = "/g/beta";
    const bar = inGroupMarkup(<BottomNav account={{ name: "Anna Rossi", isAdmin: true }} />);
    const hrefs = [...bar.matchAll(/href="([^"]*)"/g)].map((match) => match[1]);
    expect(hrefs).toEqual(
      expect.arrayContaining([
        "/g/beta",
        "/g/beta/catalog",
        "/g/beta/watchlist",
        "/g/beta/admin",
        "/profile",
      ]),
    );
    // The history is reached from the Home and the profile, not from the bar.
    expect(hrefs).not.toContain("/g/beta/history");
    expect(hrefs.filter((href) => /^\/(catalog|watchlist|history|admin)/.test(href))).toEqual([]);
    expect(bar.match(/aria-current="page"/g)).toHaveLength(1);
    expect(bar).toMatch(/aria-current="page"[^>]*>.*Home/);
    pathname.current = "/g/beta/catalog";
    const admin = inGroupMarkup(<AdminNav />);
    expect(admin).toContain('href="/g/beta/admin/members"');
  });

  it("the bar lights up Profilo on the profile and on every administration page", () => {
    for (const path of ["/profile", "/admin", "/admin/members", "/admin/audit"]) {
      pathname.current = path === "/profile" ? path : `/g/beta${path}`;
      const bar = inGroupMarkup(<BottomNav />);
      expect(bar.match(/aria-current="page"/g), path).toHaveLength(1);
      expect(bar, path).toMatch(/aria-current="page"[^>]*>.*Profilo/);
    }
    pathname.current = "/g/beta/catalog";
  });

  it("from 1024 px the account link replaces the Profilo tab, and carries the current page", () => {
    pathname.current = "/profile";
    const bar = inGroupMarkup(<BottomNav account={{ name: "Anna Rossi", isAdmin: false }} />);
    // The tab is hidden on desktop; the link with the name is the one that stays and lights up.
    expect(bar).toContain('<li class="flex-1 lg:flex-none lg:hidden"><a aria-current="page"');
    expect(bar).toMatch(
      /<a aria-current="page" class="[^"]*" href="\/profile"><span[^>]*>[^<]*<\/span><span class="truncate">Anna Rossi/,
    );
    // On a phone the same tab shows the avatar and the name, and keeps "profilo" for screen readers.
    expect(bar).toContain(
      '<span class="max-w-full truncate">Anna Rossi</span><span class="sr-only"> (profilo)</span>',
    );
    // Without an account there is no such link, so the tab stays on every width.
    expect(inGroupMarkup(<BottomNav />)).not.toContain("lg:flex-none lg:hidden");
    pathname.current = "/g/beta/catalog";
  });

  it("the page header can hold an action with a name", async () => {
    const page = (
      <PageHeader
        title="Film"
        action={
          <a href="/admin" aria-label="Amministrazione">
            <ShieldCheck aria-hidden />
          </a>
        }
      />
    );
    expect(await violationsOf(page)).toEqual([]);
  });

  it("the back button and the admin dashboard have no violations", async () => {
    const screening = {
      id: "s1",
      movieId: "m1",
      tmdbId: 1,
      title: "Interstellar",
      posterPath: null,
      status: "SELECTED",
      selectionMethod: "WEIGHTED",
      selectionSource: "MANUAL",
      selectedAt: new Date(),
      scheduledFor: new Date(),
      originalScheduledFor: null,
      watchedAt: null,
      selectedBy: null,
    } as const;
    const page = (
      <>
        <BackButton fallbackHref="/catalog" />
        <ActiveScreeningCard timeZone="Europe/Rome" screening={screening} />
        <ActiveScreeningCard
          timeZone="Europe/Rome"
          screening={{ ...screening, status: "POSTPONED" }}
        />
        <ActiveScreeningCard timeZone="Europe/Rome" screening={null} />
        <AdminSectionList
          sections={[{ href: "/admin/members", title: "Membri", status: "5 membri", icon: Users }]}
        />
      </>
    );
    expect(await violationsOf(page)).toEqual([]);
  });

  it("loading placeholders are announced once", async () => {
    const page = (
      <LoadingShell label="Caricamento">
        <HeaderSkeleton />
        <MovieHeroSkeleton />
        <ListRowsSkeleton rows={2} />
      </LoadingShell>
    );
    expect(await violationsOf(page)).toEqual([]);
    expect(inGroupMarkup(page).match(/role="status"/g)).toHaveLength(1);
  });

  it("the brand mark has a name, with or without a link, and hides the drawing", async () => {
    expect(await violationsOf(<BrandMark href="/" />)).toEqual([]);
    expect(await violationsOf(<BrandMark />)).toEqual([]);
    const linked = inGroupMarkup(<BrandMark href="/" />);
    expect(linked).toContain('href="/"');
    expect(linked).toContain('aria-hidden="true"');
    expect(inGroupMarkup(<BrandMark />)).not.toContain("<a ");
  });

  it("a native select with a label is accessible and shares the field border", async () => {
    const field = (
      <div>
        <label htmlFor="s">Genere</label>
        <NativeSelect id="s" defaultValue="">
          <option value="">Tutti</option>
        </NativeSelect>
      </div>
    );
    expect(await violationsOf(field)).toEqual([]);
    expect(inGroupMarkup(field)).toContain("border-input");
  });

  it("empty and error states are announced with a heading", async () => {
    expect(
      await violationsOf(
        <EmptyState icon={Clapperboard} title="Nessun film" description="Niente da mostrare." />,
      ),
    ).toEqual([]);
    expect(
      await violationsOf(<AuthError error={new Error("x")} reset={() => undefined} />),
    ).toEqual([]);
    expect(inGroupMarkup(<AuthError error={new Error("x")} reset={() => undefined} />)).toContain(
      "<h1",
    );
  });
});

describe("page designs (D3)", () => {
  const longText = "Una trama molto lunga. ".repeat(20);

  it("the movie hero, the ticket and the long text have no violations", async () => {
    const page = (
      <MovieHero
        backdropPath="/back.jpg"
        posterPath="/poster.jpg"
        title="Interstellar"
        decorativePoster
      >
        <h2>Interstellar</h2>
        <ScreeningTicket
          timeZone="Europe/Rome"
          scheduledFor={new Date("2026-03-05T20:00:00Z")}
          postponed={false}
          chosenBy="Estratto a sorte"
          now={new Date("2026-03-01T10:00:00Z")}
        />
        <ExpandableText text={longText} />
        <ExpandableText text="Breve." />
      </MovieHero>
    );
    expect(await violationsOf(page)).toEqual([]);
  });

  it("the ticket says when the evening is, and whether it is still ahead", () => {
    const upcoming = inGroupMarkup(
      <ScreeningTicket
        timeZone="Europe/Rome"
        scheduledFor={new Date("2026-03-05T20:00:00Z")}
        postponed={false}
        chosenBy="Estratto a sorte"
        now={new Date("2026-03-01T10:00:00Z")}
      />,
    );
    expect(upcoming).toContain("Prossima serata");
    expect(upcoming).toContain("21:00");
    expect(upcoming).toContain("Selezionata");
    const past = inGroupMarkup(
      <ScreeningTicket
        timeZone="Europe/Rome"
        scheduledFor={new Date("2026-03-05T20:00:00Z")}
        postponed
        chosenBy="Scelto da Anna"
        now={new Date("2026-03-09T10:00:00Z")}
      />,
    );
    expect(past).toContain("Serata prevista");
    expect(past).toContain("Posticipata");
    expect(
      inGroupMarkup(
        <ScreeningTicket
          timeZone="Europe/Rome"
          scheduledFor={null}
          postponed={false}
          chosenBy="x"
        />,
      ),
    ).toContain("Data da definire");
  });

  it("the long text folds to four lines behind a native control and short text has none", () => {
    const long = inGroupMarkup(<ExpandableText text={longText} />);
    expect(long).toContain("line-clamp-4");
    expect(long).toContain("<details");
    expect(long).toContain("Leggi tutto");
    expect(inGroupMarkup(<ExpandableText text="Breve." />)).not.toContain("<details");
  });

  it("the movie facts have a trailer button that loads nothing until pressed, and a cast list", async () => {
    const extras = {
      tagline: null,
      voteAverage: 8.4,
      voteCount: 100,
      originalLanguage: "en",
      countries: ["US"],
      directors: ["Christopher Nolan"],
      writers: ["Jonathan Nolan", "Christopher Nolan"],
      cast: [{ name: "Anne Hathaway", character: "Brand" }],
      trailerKey: "zSWdZVtXT7E",
      fallbackOverview: null,
    };
    expect(await violationsOf(<MovieFacts extras={extras} title="Interstellar" />)).toEqual([]);
    const html = inGroupMarkup(<MovieFacts extras={extras} title="Interstellar" />);
    expect(html).toContain("Guarda il trailer");
    // Closed: nothing of YouTube is on the page yet.
    expect(html).not.toContain("youtube");
    expect(html).not.toContain("<iframe");
    expect(inGroupMarkup(<MovieFacts extras={null} title="Interstellar" />)).toBe("");
  });

  it("the view switch is a labelled group of two toggle buttons", async () => {
    expect(await violationsOf(<CatalogViewToggle />)).toEqual([]);
  });

  it("with the deck on, the view switch adds Carte as a link and marks it when it is the page", async () => {
    const cards = (active: boolean) => ({
      active,
      cardsHref: "/catalog?genre=878&view=cards",
      resultsHref: "/catalog?genre=878",
    });
    const results = inGroupMarkup(<CatalogViewToggle cards={cards(false)} />);
    expect(results).toContain('href="/g/beta/catalog?genre=878&amp;view=cards"');
    expect(results).toContain("Carte");
    expect(results.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(results).not.toContain('aria-current="page"');
    expect(await violationsOf(<CatalogViewToggle cards={cards(false)} />)).toEqual([]);

    // On the deck, grid and list lead back to the results (with the filters) and none is pressed.
    const deck = inGroupMarkup(<CatalogViewToggle cards={cards(true)} />);
    expect(deck).toContain('href="/g/beta/catalog?genre=878"');
    expect(deck).not.toContain("aria-pressed");
    expect(deck.match(/aria-current="page"/g)).toHaveLength(1);
    expect(deck).toMatch(/aria-current="page"[^>]*>.*Carte/);
    expect(await violationsOf(<CatalogViewToggle cards={cards(true)} />)).toEqual([]);
  });

  it("the filter form of the deck has no text search, keeps the view, and applies from the panel", async () => {
    const form = (
      <CatalogFilters
        query={{ page: 1, view: "cards", genre: 878 }}
        genres={[{ id: 878, name: "Fantascienza" }]}
        action="/g/beta/catalog"
        cards
      />
    );
    const markup = inGroupMarkup(form);
    expect(markup).toContain('name="view" value="cards"');
    expect(markup).not.toContain('name="q"');
    expect(markup).toContain("Applica i filtri");
    expect(markup).toContain("Filtri del mazzo");
    // "A sorpresa" is the deck's own order: the grid's form does not offer it.
    expect(markup).toContain("A sorpresa");
    expect(
      inGroupMarkup(<CatalogFilters query={{ page: 1 }} genres={[]} action="/g/beta/catalog" />),
    ).not.toContain("A sorpresa");
    expect(await violationsOf(form)).toEqual([]);
    // The deck's default order is the rating, so only another order counts as a filter.
    const rated = inGroupMarkup(
      <CatalogFilters
        query={{ page: 1, view: "cards", sort: "rating" }}
        genres={[]}
        action="/x"
        cards
      />,
    );
    expect(rated).not.toContain("attivi");
  });

  it("the theme shortcuts stay in the deck when the member is in it", () => {
    const theme = { genres: [{ id: 27, name: "Horror" }] };
    expect(inGroupMarkup(<ThemeBanner theme={theme} catalogShortcuts view="cards" />)).toContain(
      "/g/beta/catalog?genre=27&amp;view=cards",
    );
    expect(inGroupMarkup(<ThemeBanner theme={theme} catalogShortcuts />)).not.toContain("view=");
  });

  it("the share button has a visible name", async () => {
    expect(await violationsOf(<ShareButton text="Giovedì guardiamo «Dune»" />)).toEqual([]);
    expect(inGroupMarkup(<ShareButton />)).toContain("Condividi");
  });

  it("the WhatsApp link has a visible name", async () => {
    expect(await violationsOf(<WhatsAppLink text="Giovedì guardiamo «Dune»" />)).toEqual([]);
    expect(inGroupMarkup(<WhatsAppLink text="x" />)).toContain("Invia su WhatsApp");
  });

  it("the bookmark has a fixed name and says whether the movie is in the list", async () => {
    const page = (
      <>
        <WatchlistButton variant="icon" tmdbId={1} movieId="m1" proposedByMe={false} />
        <WatchlistButton variant="icon" tmdbId={1} movieId="m1" proposedByMe />
        <WatchlistButton tmdbId={1} movieId="m1" proposedByMe={false} />
        <WatchlistButton tmdbId={1} movieId="m1" proposedByMe />
        <WatchlistButton variant="remove" tmdbId={1} movieId="m1" proposedByMe />
        <OtherServices names={["Prime Video", "Tubi"]} />
      </>
    );
    expect(await violationsOf(page)).toEqual([]);
    const icon = inGroupMarkup(
      <WatchlistButton variant="icon" tmdbId={1} movieId="m1" proposedByMe />,
    );
    expect(icon).toContain('aria-label="Rimuovi dalla mia lista"');
    expect(icon).not.toContain("aria-pressed");
  });

  it("the theme banner, tag and form have names, and the banner links read on their own", async () => {
    const theme = {
      name: "Notte horror",
      genres: [
        { id: 27, name: "Horror" },
        { id: 53, name: "Thriller" },
      ],
      decade: 1980,
    };
    const genres = theme.genres.concat([{ id: 35, name: "Commedia" }]);
    const page = (
      <>
        <h2>Tema</h2>
        <ThemeBanner theme={theme} summary="2 film su 5 rispettano il tema." catalogShortcuts />
        <ThemeTag theme={theme} />
        <ThemeForm genres={genres} current={null} />
        <ThemeForm genres={[]} current={theme} />
      </>
    );
    expect(await violationsOf(page)).toEqual([]);
    // A page shows one banner: landmarks must be unique, so the variants are checked apart.
    expect(await violationsOf(<ThemeBanner theme={{ decade: 1980 }} />)).toEqual([]);
    expect(
      await violationsOf(
        <ScreeningDateBanner timeZone="Europe/Rome" date={new Date("2026-03-05T20:00:00Z")} />,
      ),
    ).toEqual([]);
    expect(
      inGroupMarkup(
        <ScreeningDateBanner timeZone="Europe/Rome" date={new Date("2026-03-05T20:00:00Z")} />,
      ),
    ).toContain("giovedì 5 marzo 2026 alle ore 21:00");
    expect(await violationsOf(<ThemeBanner theme={{ decade: 1980 }} catalogShortcuts />)).toEqual(
      [],
    );
    const markup = inGroupMarkup(<ThemeBanner theme={theme} catalogShortcuts />);
    expect(markup).toContain("Notte horror");
    expect(markup).toContain("Horror, Thriller · Anni ’80");
    expect(markup).toContain("/catalog?genre=27");
    expect(markup).not.toContain("maxRuntime");
    expect(markup).toContain("Cerca Thriller");
  });

  it("the attendance panel names its buttons, says which is chosen and lists the answers", async () => {
    const attendance = {
      screeningId: "s1",
      responses: [
        { profileId: "a", displayName: "Anna", status: "YES" as const },
        { profileId: "b", displayName: "Marco", status: "MAYBE" as const },
      ],
      pending: [{ profileId: "c", displayName: "Luca" }],
      mine: "YES" as const,
    };
    const page = (
      <>
        <h2>Serata</h2>
        <AttendancePanel attendance={attendance} />
        <AttendancePanel attendance={{ ...attendance, screeningId: "s2", pending: [] }} watched />
        <AttendancePanel
          attendance={{ screeningId: "s3", responses: [], pending: [], mine: null }}
          headingLevel={3}
        />
      </>
    );
    expect(await violationsOf(page)).toEqual([]);
    const markup = inGroupMarkup(<AttendancePanel attendance={attendance} />);
    expect(markup).toContain("Ci sarai?");
    expect(markup).toContain("Ci sono (1)");
    expect(markup).toContain("Senza risposta:");
    expect(markup).toMatch(/aria-pressed="true"[^>]*>Ci sono</);
    const watched = inGroupMarkup(<AttendancePanel attendance={attendance} watched />);
    expect(watched).not.toContain("Forse");
    expect(watched).toContain("Non c’ero");
  });

  it("the attendance panel of an announced evening, before the movie, has its own heading level", async () => {
    // On the Home it sits right under the page's h1, with no screening yet.
    const evening = {
      responses: [{ profileId: "a", displayName: "Anna", status: "NO" as const }],
      pending: [],
      mine: null,
    };
    expect(
      await violationsOf(
        <>
          <h1>Film della settimana</h1>
          <AttendancePanel attendance={evening} headingLevel={2} />
        </>,
      ),
    ).toEqual([]);
    const markup = inGroupMarkup(<AttendancePanel attendance={evening} headingLevel={2} />);
    expect(markup).toMatch(/<h2[^>]*>Chi viene<\/h2>/);
    expect(markup).toContain("Forse");
    expect(markup).toContain("Non ci sono (1)");
  });

  it("the rating panel has a named radio group, a labelled comment and says who voted what", async () => {
    const votes = {
      screeningId: "s1",
      entries: [
        {
          profileId: "a",
          displayName: "Anna",
          score: 5,
          comment: "Capolavoro",
          updatedAt: new Date(),
        },
        { profileId: null, displayName: null, score: 2, comment: null, updatedAt: new Date() },
      ],
      average: 3.5,
      mine: { score: 5, comment: "Capolavoro" },
      viewerAttended: true,
    };
    const page = (
      <>
        <h2>Mese</h2>
        <h3>Film</h3>
        <RatingPanel ratings={votes} />
        <RatingPanel
          ratings={{
            ...votes,
            screeningId: "s2",
            entries: [],
            average: null,
            mine: null,
            viewerAttended: false,
          }}
        />
      </>
    );
    expect(await violationsOf(page)).toEqual([]);
    const markup = inGroupMarkup(<RatingPanel ratings={votes} />);
    expect(markup).toContain("3,5 su 5 · 2 voti");
    expect(markup).toContain("Ex membro");
    expect(markup).toContain("Aggiorna il voto");
    expect(markup).toMatch(/<input[^>]*checked=""[^>]*value="5"/);
    const stranger = inGroupMarkup(
      <RatingPanel
        ratings={{ ...votes, mine: null, viewerAttended: false, entries: [], average: null }}
      />,
    );
    expect(stranger).toContain("C’ero anch’io");
    expect(stranger).not.toContain("Salva il voto");
    // With the attendance buttons on the same card a second button would do the same thing.
    const withAttendance = inGroupMarkup(
      <RatingPanel
        attendanceShown
        ratings={{ ...votes, mine: null, viewerAttended: false, entries: [], average: null }}
      />,
    );
    expect(withAttendance).not.toContain("C’ero anch’io");
    expect(withAttendance).toContain("«C’ero» qui sopra");
  });

  it("the statistics bars write every value and hide the bar", async () => {
    const bars = (
      <>
        <h2>Generi</h2>
        <StatBars
          unit={["film", "film"]}
          items={[
            { key: "27", name: "Horror", count: 3, note: "voto medio 4,5 su 5" },
            { key: "18", name: "Dramma", count: 1 },
          ]}
        />
      </>
    );
    expect(await violationsOf(bars)).toEqual([]);
    const markup = inGroupMarkup(
      <StatBars unit={["serata", "serate"]} items={[{ key: "a", name: "Anna", count: 1 }]} />,
    );
    expect(markup).toContain("1 serata");
    expect(markup).toContain('aria-hidden="true"');
  });

  it("the segmented control marks the current view", async () => {
    const control = (
      <SegmentedControl
        label="Viste"
        segments={[
          { href: "/watchlist", label: "La mia lista", count: 4, active: true },
          { href: "/watchlist?view=shared", label: "Condivisa", count: 12, active: false },
        ]}
      />
    );
    expect(await violationsOf(control)).toEqual([]);
    const out = inGroupMarkup(control);
    expect(out.match(/aria-current="page"/g)).toHaveLength(1);
    expect(out).toContain("· 12");
  });

  it("avatars are decorative and the stack carries the names", async () => {
    const page = (
      <>
        <MemberAvatar name="Anna Rossi" />
        <AvatarStack names={["Anna", "Marco", "Luca", "Sara"]} />
        <WeightDots weight={3} total={5} />
        <WeightDots weight={1} total={5} />
      </>
    );
    expect(await violationsOf(page)).toEqual([]);
    const stack = inGroupMarkup(<AvatarStack names={["Anna", "Marco", "Luca", "Sara"]} />);
    expect(stack).toContain('title="Anna, Marco, Luca, Sara"');
    expect(stack).toContain("+1");
    expect(inGroupMarkup(<AvatarStack names={[]} />)).toBe("");
    expect(inGroupMarkup(<WeightDots weight={1} total={5} />)).toContain("1 proposta su 5<");
  });

  it("filter chips, the page bar and empty states with an action have no violations", async () => {
    const page = (
      <>
        <ActiveFilters
          query={{ q: "dune", genre: 878, year: 2021, page: 1 }}
          genres={[{ id: 878, name: "Fantascienza" }]}
        />
        <PageNav label="Pagine" page={2} totalPages={3} hrefFor={(n) => `/history?page=${n}`} />
        <EmptyState icon={Users} title="Nessuno" description="Ancora nessuno.">
          <a href="/catalog">Vai al catalogo</a>
        </EmptyState>
      </>
    );
    expect(await violationsOf(page)).toEqual([]);
  });
});

describe("motion (D4)", () => {
  it("the draw form and the reel have names, and the reel hides its decoration", async () => {
    expect(
      await violationsOf(
        <GenreWheelSpin labels={["Azione", "Commedia"]} winnerIndex={1} onFinished={() => {}} />,
      ),
    ).toEqual([]);
    expect(await violationsOf(<ThemeGenreDraw current={false} />)).toEqual([]);
    expect(
      await violationsOf(
        <MemberDrawControl
          members={[
            { profileId: "a", displayName: "Anna" },
            { profileId: "b", displayName: "Bruno" },
          ]}
          announced
        />,
      ),
    ).toEqual([]);
    expect(
      await violationsOf(
        <MemberBanner
          announced={{
            member: { id: "a", name: "Anna" },
            round: [],
            excluded: [],
            restarted: false,
          }}
          viewerProfileId="b"
        />,
      ),
    ).toEqual([]);
    expect(await violationsOf(<DrawPanel />)).toEqual([]);
    expect(await violationsOf(<DrawPanel offerAvoidRepeats />)).toEqual([]);
    expect(await violationsOf(<DrawPanel offerAvoidRepeats memberAnnounced />)).toEqual([]);
    expect(await violationsOf(<RedrawPanel screeningId="s1" />)).toEqual([]);
    expect(
      await violationsOf(
        <>
          <h2>Nessuna proiezione attiva</h2>
          <ScreeningFlow
            timeZone="Europe/Rome"
            announced={null}
            defaultDate="2026-03-05T21:00"
            dateRequired
            slotHint="Proposta: il prossimo giorno fisso del gruppo."
            allowDraw
            draw={{}}
          />
        </>,
      ),
    ).toEqual([]);
    const reel = (
      <DrawReel
        decoys={["/a.jpg", "/b.jpg"]}
        winner={{ title: "Dune", posterPath: null }}
        onFinished={() => undefined}
      />
    );
    expect(await violationsOf(reel)).toEqual([]);
    const html = inGroupMarkup(reel);
    expect(html).toContain('role="status"');
    expect(html).toContain("Estrazione in corso");
  });

  it("a poster that travels between pages keeps its alternative text", async () => {
    expect(
      await violationsOf(
        <MovieHero
          backdropPath={null}
          posterPath="/poster.jpg"
          title="Interstellar"
          posterTransitionName="poster-157336"
        >
          <p>Dettagli</p>
        </MovieHero>,
      ),
    ).toEqual([]);
  });
});

describe("pages behind a session", () => {
  it("admin forms have a name and a label on every field", async () => {
    const forms = (
      <>
        <AdminAction endpoint="/api/admin/settings" method="PUT" label="Salva">
          <AdminSelect
            name="selectionMethod"
            label="Metodo"
            options={[
              ["WEIGHTED", "Pesato"],
              ["UNIFORM", "Uniforme"],
            ]}
            defaultValue="WEIGHTED"
          />
          <AdminSwitch name="includeRentals" label="Noleggio" hint="Spiegazione" defaultChecked />
          <AdminInput name="screeningTime" label="Ora abituale" type="time" />
        </AdminAction>
        <AdminAction
          endpoint="/api/admin/features/ATTENDANCE"
          method="PATCH"
          label="Salva: Presenze"
        >
          <AdminSwitch name="enabled" label="Presenze" hint="Chi c’è." defaultChecked={false} />
        </AdminAction>
        <AdminAction
          endpoint="/api/admin/features/RATINGS"
          method="PATCH"
          label="Salva: Valutazioni"
        >
          <AdminSwitch name="enabled" label="Valutazioni" hint="Voti." defaultChecked />
        </AdminAction>
        <AdminAction endpoint="/api/admin/providers" method="PUT" label="Salva provider">
          <AdminCheckbox
            name="providerIds"
            value={8}
            logoUrl="https://image.tmdb.org/t/p/w92/n.jpg"
          >
            Netflix
          </AdminCheckbox>
          <AdminCheckbox name="providerIds" value={119}>
            Amazon
          </AdminCheckbox>
        </AdminAction>
        <AdminAction
          endpoint="/api/admin/screenings/s1/cancel"
          label="Annulla"
          confirmText="Sicuro?"
        >
          <AdminTextarea name="reason" label="Motivo" />
        </AdminAction>
        <AdminAction endpoint="/api/admin/invitations" label="Crea invito">
          <AdminSegmented
            name="expiresInDays"
            label="Scade tra"
            defaultValue={7}
            options={[
              [1, "1 giorno"],
              [3, "3 giorni"],
              [7, "7 giorni"],
            ]}
          />
        </AdminAction>
        <AdminAction endpoint="/api/admin/screenings/s1/postpone" label="Posticipa">
          <AdminInput
            name="scheduledFor"
            label="Nuova data"
            type="datetime-local"
            timeZone="Europe/Rome"
            required
            hint="Se lo lasci vuoto: giovedì 29 ottobre alle 21:00."
          />
        </AdminAction>
        <AdminAction
          endpoint="/api/admin/providers"
          method="PUT"
          label="Salva servizi"
          payload={{ providerIds: [8] }}
          stickySubmit
        >
          <ProviderPicker
            providers={[
              { id: 8, name: "Netflix", logoUrl: null },
              { id: 119, name: "Amazon Prime Video", logoUrl: null },
              { id: 500, name: "Mubi Amazon Channel", logoUrl: null },
            ]}
            initiallySelected={[8]}
          />
        </AdminAction>
        <MovieChooser />
      </>
    );
    expect(await violationsOf(forms)).toEqual([]);
  });

  it("two forms with a field of the same name label each field with its own text", async () => {
    // The Proiezione page has a "reason" in the postpone form and one in the cancel form.
    const forms = (
      <>
        <AdminAction endpoint="/api/admin/screenings/s1/postpone" label="Posticipa">
          <AdminTextarea name="reason" label="Motivo (facoltativo)" />
        </AdminAction>
        <AdminAction endpoint="/api/admin/screenings/s1/cancel" label="Annulla">
          <AdminTextarea name="reason" label="Motivo" required />
        </AdminAction>
      </>
    );
    expect(await violationsOf(forms)).toEqual([]);
    const labels = [...document.querySelectorAll("textarea")].map((field) =>
      [...(field.labels ?? [])].map((label) => label.textContent),
    );
    expect(labels).toEqual([["Motivo (facoltativo)"], ["Motivo"]]);
  });

  it("the profile form has a label on its field", async () => {
    expect(await violationsOf(<ProfileForm displayName="Mauro" />)).toEqual([]);
  });

  it("the group shortcuts are links with a readable name", async () => {
    const members = [
      { profileId: "1", displayName: "Anna", avatarColor: "blue", avatarCreature: null },
      { profileId: "2", displayName: "Marco", avatarColor: null, avatarCreature: "k3f9a2zq" },
    ];
    expect(await violationsOf(<GroupShortcuts members={members} />)).toEqual([]);
    expect(inGroupMarkup(<GroupShortcuts members={members} />)).toContain("2 persone nel gruppo");
  });

  it("the install section shows nothing before the browser says what applies", () => {
    expect(inGroupMarkup(<InstallApp />)).toBe("");
    expect(inGroupMarkup(<InstallBanner />)).toBe("");
  });

  it("the avatar form groups its options and names each one", async () => {
    expect(await violationsOf(<AvatarForm name="Mauro" color="blue" creature={null} />)).toEqual(
      [],
    );
  });
});

describe("the catalog deck", () => {
  const card = {
    movieId: "m1",
    tmdbId: 157336,
    title: "Interstellar",
    releaseDate: "2014-11-04",
    overview: "Un gruppo di esploratori attraversa un wormhole.",
    posterPath: "/poster.jpg",
    voteAverage: 8.4,
    providers: ["Netflix"],
    proposedBy: [] as string[],
    hiddenProposers: 0,
    raisesOdds: false,
  };

  it("the card is a named group and the choices are buttons with a visible name", async () => {
    const markup = inGroupMarkup(
      <SwipeDeck
        initialCards={[card]}
        initialNextPage={2}
        dismissedHref="/catalog/swipe?view=dismissed"
      />,
    );
    expect(markup).toContain('aria-roledescription="carta"');
    expect(markup).toContain("Non mi interessa");
    expect(markup).toContain("Aggiungi alla mia lista");
    expect(markup).toContain('role="status"');
    expect(
      await violationsOf(
        <SwipeDeck
          initialCards={[card]}
          initialNextPage={null}
          dismissedHref="/catalog/swipe?view=dismissed"
        />,
      ),
    ).toEqual([]);
  });

  it("a card already proposed by others names them, and says what adding it does only in a weighted draw", async () => {
    const proposed = { ...card, proposedBy: ["Giulia", "Anna"], raisesOdds: true };
    const deck = (cards: (typeof proposed)[]) => (
      <SwipeDeck initialCards={cards} initialNextPage={null} dismissedHref="/x" />
    );
    const weighted = inGroupMarkup(deck([proposed]));
    expect(weighted).toContain("Già proposto da Giulia e Anna");
    expect(weighted).toContain("Aggiungendolo aumenti le sue probabilità.");
    const uniform = inGroupMarkup(deck([{ ...proposed, raisesOdds: false }]));
    expect(uniform).toContain("Già proposto da Giulia e Anna");
    expect(uniform).not.toContain("probabilità");
    expect(inGroupMarkup(deck([card]))).not.toContain("Già proposto");
    expect(await violationsOf(deck([proposed]))).toEqual([]);
  });

  it("the buttons wrap instead of overflowing", () => {
    const markup = inGroupMarkup(
      <SwipeDeck initialCards={[card]} initialNextPage={null} dismissedHref="/x" />,
    );
    expect(markup.match(/whitespace-normal/g)?.length).toBeGreaterThanOrEqual(2);
    expect(markup).toContain("flex-wrap");
  });

  it("a deck emptied by the filters says so and offers to remove them", async () => {
    const empty = (
      <SwipeDeck
        initialCards={[]}
        initialNextPage={null}
        filters={{ genre: 878 }}
        clearFiltersHref="/catalog?view=cards"
        dismissedHref="/catalog/swipe?view=dismissed"
      />
    );
    const markup = inGroupMarkup(empty);
    expect(markup).toContain("Nessun altro film con questi filtri");
    expect(markup).toContain('href="/g/beta/catalog?view=cards"');
    expect(markup).toContain("Rivedi gli scartati");
    expect(await violationsOf(empty)).toEqual([]);
    // Without filters it is still the whole deck that ran out.
    expect(
      inGroupMarkup(
        <SwipeDeck
          initialCards={[]}
          initialNextPage={null}
          clearFiltersHref="/catalog?view=cards"
          dismissedHref="/x"
        />,
      ),
    ).toContain("Hai visto tutto il mazzo");
  });

  it("an empty deck says so and points to the dismissed movies", async () => {
    const empty = (
      <SwipeDeck
        initialCards={[]}
        initialNextPage={null}
        dismissedHref="/catalog/swipe?view=dismissed"
      />
    );
    expect(inGroupMarkup(empty)).toContain("Hai visto tutto il mazzo");
    expect(await violationsOf(empty)).toEqual([]);
  });

  it("the dismissed list has a named button for every movie", async () => {
    const list = (
      <DismissedList
        movies={[
          {
            id: "m1",
            tmdbId: 1,
            title: "Interstellar",
            releaseDate: "2014-11-04",
            posterPath: "/p.jpg",
          },
          { id: "m2", tmdbId: 2, title: "Senza locandina", releaseDate: null, posterPath: null },
        ]}
      />
    );
    expect(inGroupMarkup(list)).toContain("Rimetti nel mazzo");
    expect(await violationsOf(list)).toEqual([]);
  });
});
