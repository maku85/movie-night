import type { Availability } from "@/lib/tmdb/eligibility";

type Proposer = { profileId: string; displayName: string };

export type VisibleProposers<P extends Proposer> = {
  /** The proposers the viewer may see by name. */
  proposers: P[];
  /** Proposers counted but not named (anonymous proposals): the draw weight still includes them. */
  hiddenProposers: number;
};

/**
 * What a viewer sees of a movie's proposers. With anonymous proposals only their own entry keeps
 * its name and id; the others become a count. The movie of the current screening is no longer
 * just a proposal: the Home names its proposers anyway, so they are shown everywhere.
 * Without a viewer every name is hidden, so a caller that forgets it cannot leak them.
 */
export function visibleProposers<P extends Proposer>(
  proposers: readonly P[],
  {
    anonymous,
    viewerProfileId,
    availability,
  }: { anonymous: boolean; viewerProfileId: string | undefined; availability?: Availability },
): VisibleProposers<P> {
  if (!anonymous || availability === "ACTIVE") {
    return { proposers: [...proposers], hiddenProposers: 0 };
  }
  const own = proposers.filter(
    (p) => viewerProfileId !== undefined && p.profileId === viewerProfileId,
  );
  return { proposers: own, hiddenProposers: proposers.length - own.length };
}
