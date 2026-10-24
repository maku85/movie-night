import type { Candidate } from "./pool";

export type MemberRef = { id: string; name: string };

export type MemberDrawCandidate = Candidate & { proposers: readonly MemberRef[] };

/** One slice of the draw: a movie inside one member's list, with its whole-number tickets. */
export type MemberCell = { movieId: string; memberId: string; weight: number };

export type MemberDraw = {
  /** Every (member, movie) pair of the round, ordered by member id then movie id. */
  cells: MemberCell[];
  /** The members who can come out this round, with how many eligible movies each has. */
  members: { id: string; name: string; movies: number }[];
  /** True when everyone with a movie had already been drawn, so a new round began. */
  restarted: boolean;
  /** Tickets every member gets: the least common multiple of the members' movie counts. */
  ticketsPerMember: number;
  totalTickets: number;
};

// `crypto.randomInt` accepts a range below 2^48.
const MAX_TICKETS = 2 ** 48;

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

function lcm(a: number, b: number): number {
  const result = (a / gcd(a, b)) * b;
  if (!Number.isSafeInteger(result)) {
    throw new RangeError("The member draw has too many tickets to draw from");
  }
  return result;
}

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The member draw as one pool of whole-number tickets, so a single random integer picks both the
 * member and the movie. Only members with at least one movie in `pool` can come out, and only
 * those not yet in `lap` (the members already drawn in the current round). When nobody is left,
 * the round starts over with every member who has a movie. Each member gets the same tickets, `L`
 * (the least common multiple of the members' movie counts); inside a member every movie weighs
 * the same, whatever the group's method. A movie proposed by several members sits in each list.
 * The base weights of the pool play no part: only who proposed what.
 */
export function buildMemberDraw(
  pool: readonly MemberDrawCandidate[],
  lap: readonly string[],
): MemberDraw {
  const byMember = new Map<string, { name: string; movies: Set<string> }>();
  for (const candidate of pool) {
    for (const member of candidate.proposers) {
      const slot = byMember.get(member.id) ?? { name: member.name, movies: new Set<string>() };
      slot.movies.add(candidate.movieId);
      byMember.set(member.id, slot);
    }
  }
  const everyone = [...byMember.entries()].sort(([a], [b]) => compare(a, b));
  if (everyone.length === 0) {
    return { cells: [], members: [], restarted: false, ticketsPerMember: 0, totalTickets: 0 };
  }

  const drawn = new Set(lap);
  const remaining = everyone.filter(([id]) => !drawn.has(id));
  const restarted = remaining.length === 0;
  const round = restarted ? everyone : remaining;

  const ticketsPerMember = round.reduce((acc, [, slot]) => lcm(acc, slot.movies.size), 1);
  const totalTickets = ticketsPerMember * round.length;
  if (!Number.isSafeInteger(totalTickets) || totalTickets >= MAX_TICKETS) {
    throw new RangeError("The member draw has too many tickets to draw from");
  }

  const cells = round.flatMap(([memberId, slot]) => {
    const weight = ticketsPerMember / slot.movies.size;
    return [...slot.movies].sort(compare).map((movieId) => ({ movieId, memberId, weight }));
  });
  return {
    cells,
    members: round.map(([id, slot]) => ({ id, name: slot.name, movies: slot.movies.size })),
    restarted,
    ticketsPerMember,
    totalTickets,
  };
}

/**
 * The members drawn so far in the current round, once `memberId` has come out of `draw`. A new
 * round starts from this member alone. Members who are no longer in the round's pool are dropped.
 */
export function nextLap(lap: readonly string[], draw: MemberDraw, memberId: string): string[] {
  const kept = draw.restarted ? [] : lap;
  return [...new Set([...kept, memberId])].sort(compare);
}

/** The movies on the draw, each once, in cell order. */
export function memberDrawMovieIds(draw: MemberDraw): string[] {
  return [...new Set(draw.cells.map((cell) => cell.movieId))];
}

export type MemberNoteInput = {
  member: MemberRef;
  movies: number;
  round: readonly { id: string; name: string; movies: number }[];
  restarted: boolean;
};

/** How the member was reached, for the history. Italian, like the other labels in this folder. */
export function memberDrawNote(draw: MemberNoteInput): string {
  const films = draw.movies === 1 ? "1 film" : `${draw.movies} film`;
  const people = draw.round.length === 1 ? "1 persona" : `${draw.round.length} persone`;
  const parts = [
    `Estrazione del partecipante: è uscito «${draw.member.name}» (${films} in lista), tra ${people} ancora nel giro con la stessa probabilità.`,
  ];
  if (draw.restarted) {
    parts.push("Nuovo giro: erano già usciti tutti.");
  }
  if (draw.movies === 1) {
    parts.push("Aveva un solo film, quindi la seconda estrazione era obbligata.");
  }
  return parts.join(" ");
}
