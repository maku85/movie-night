import type { Database } from "@/lib/db/types";
import type { TmdbClient } from "@/lib/tmdb/types";
import type { Actor } from "./authorization";
import { getOffersForMovies } from "./availability-service";
import { loadGroupContext } from "./group-context-service";
import { loadProviderDirectory } from "./provider-service";
import { getCurrentScreening } from "./screening-service";

export async function getHomeScreening(db: Database, client: TmdbClient, actor: Actor) {
  const screening = await getCurrentScreening(db, actor);
  if (!screening) return null;
  const context = await loadGroupContext(db, actor.groupId);
  const [offersByMovie, directory] = await Promise.all([
    getOffersForMovies(db, client, [{ id: screening.movieId, tmdbId: screening.tmdbId }], {
      region: context.region,
    }),
    loadProviderDirectory(client, context.region, context.providers),
  ]);
  const offers = offersByMovie.get(screening.movieId);
  return {
    screening,
    offers:
      offers?.filter(
        (offer) =>
          context.providerIds.has(offer.providerId) &&
          context.allowedTypes.includes(offer.monetizationType),
      ) ?? [],
    availabilityUnknown: offers == null,
    directory,
  };
}
