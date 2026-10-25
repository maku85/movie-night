import type { RandomInt } from "./random";

export type MemberRef = { id: string; name: string };

export type MemberDraw = {
  /** The member drawn. */
  member: MemberRef;
  /** The members who could have come out, in id order: the wheel the admin sees. */
  wheel: MemberRef[];
  /** The members the admin took out of this draw by hand. */
  excluded: MemberRef[];
  /** True when everyone left had already been drawn, so a new round began. */
  restarted: boolean;
};

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Draws the member whose list the next evening is chosen from. Everyone has the same chance, and
 * nobody comes out twice until everyone has: `lap` holds the members already drawn in the current
 * round, and they sit out. Members the admin took out by hand (`excludedIds`) are not in this draw
 * at all and do not use up a turn. When nobody is left the round starts over with every member who
 * is in the draw. One random integer, one member; the order is fixed (by id) so a ticket always
 * lands on the same member.
 */
export function pickDrawMember(
  members: readonly MemberRef[],
  lap: readonly string[],
  excludedIds: readonly string[],
  randomInt: RandomInt,
): MemberDraw {
  const out = new Set(excludedIds);
  const sorted = [...new Map(members.map((member) => [member.id, member])).values()].sort((a, b) =>
    compare(a.id, b.id),
  );
  const inDraw = sorted.filter((member) => !out.has(member.id));
  if (inDraw.length === 0) {
    throw new RangeError("There is nobody to draw from");
  }
  const drawn = new Set(lap);
  const remaining = inDraw.filter((member) => !drawn.has(member.id));
  const restarted = remaining.length === 0;
  const wheel = restarted ? inDraw : remaining;
  const ticket = randomInt(wheel.length);
  if (!Number.isInteger(ticket) || ticket < 0 || ticket >= wheel.length) {
    throw new RangeError(
      `Random source returned ${ticket}, expected an integer below ${wheel.length}`,
    );
  }
  return {
    member: wheel[ticket],
    wheel,
    excluded: sorted.filter((member) => out.has(member.id)),
    restarted,
  };
}

/**
 * The members drawn so far in the current round, once `memberId` has come out. A new round starts
 * from this member alone. Members who left the group stay in the list until the round ends: they
 * are never drawn again, so it does no harm.
 */
export function nextLap(lap: readonly string[], restarted: boolean, memberId: string): string[] {
  const kept = restarted ? [] : lap;
  return [...new Set([...kept, memberId])].sort(compare);
}

export type MemberNoteInput = {
  member: MemberRef;
  /** Movies the member had in the draw of the movie. */
  movies: number;
  round: readonly MemberRef[];
  excluded: readonly string[];
  restarted: boolean;
};

/** How the member was reached, for the history. Italian, like the other labels in this folder. */
export function memberDrawNote(draw: MemberNoteInput): string {
  const films = draw.movies === 1 ? "1 film" : `${draw.movies} film`;
  const people = draw.round.length === 1 ? "1 persona" : `${draw.round.length} persone`;
  const parts = [
    `Estrazione del partecipante: è uscito «${draw.member.name}», tra ${people} ancora nel giro con la stessa probabilità. Il film è stato estratto tra i suoi ${films}.`,
  ];
  if (draw.restarted) {
    parts.push("Nuovo giro: erano già usciti tutti.");
  }
  if (draw.excluded.length > 0) {
    parts.push(`Tolti a mano dall’estrazione: ${draw.excluded.join(", ")}.`);
  }
  return parts.join(" ");
}
