import { describe, expect, it } from "vitest";
import { memberDrawNote, nextLap, pickDrawMember } from "@/lib/selection/member-draw";

const A = { id: "a", name: "Anna" };
const B = { id: "b", name: "Bruno" };
const C = { id: "c", name: "Carla" };
const D = { id: "d", name: "Dario" };
const ticketOf = (ticket: number) => (max: number) => ticket % max;

describe("pickDrawMember", () => {
  it("gives every member the same chance: every ticket lands on a different one, by id", () => {
    const winners = [0, 1, 2, 3].map(
      (t) => pickDrawMember([D, B, A, C], [], [], ticketOf(t)).member.id,
    );
    expect(winners).toEqual(["a", "b", "c", "d"]);
  });

  it("leaves out the members already drawn in this round", () => {
    const draw = pickDrawMember([A, B, C], ["a", "c"], [], ticketOf(0));
    expect(draw.member).toEqual(B);
    expect(draw.wheel).toEqual([B]);
    expect(draw.restarted).toBe(false);
  });

  it("starts a new round, with everyone, when nobody is left", () => {
    const draw = pickDrawMember([A, B, C], ["a", "b", "c"], [], ticketOf(1));
    expect(draw.restarted).toBe(true);
    expect(draw.wheel).toEqual([A, B, C]);
  });

  it("takes out the members the admin removed, who keep their turn", () => {
    const draw = pickDrawMember([A, B, C, D], [], ["b", "d"], ticketOf(0));
    expect(draw.wheel).toEqual([A, C]);
    expect(draw.excluded).toEqual([B, D]);
    // They were never on the wheel, so a lap that lists them does not matter either.
    expect(pickDrawMember([A, B], ["a"], ["a"], ticketOf(0)).member).toEqual(B);
  });

  it("starts a new round among the members who are in the draw when only removed ones were left", () => {
    const draw = pickDrawMember([A, B, C], ["a", "b"], ["c"], ticketOf(0));
    expect(draw.restarted).toBe(true);
    expect(draw.wheel).toEqual([A, B]);
  });

  it("ignores a drawn id that is not a member any more, and lists a member twice once", () => {
    const draw = pickDrawMember([A, A, B], ["gone"], [], ticketOf(0));
    expect(draw.wheel).toEqual([A, B]);
    expect(draw.restarted).toBe(false);
  });

  it("refuses an empty draw and a ticket outside the wheel", () => {
    expect(() => pickDrawMember([], [], [], ticketOf(0))).toThrow(RangeError);
    expect(() => pickDrawMember([A], [], ["a"], ticketOf(0))).toThrow(RangeError);
    expect(() => pickDrawMember([A, B], [], [], () => 2)).toThrow(RangeError);
  });
});

describe("nextLap", () => {
  it("adds the member drawn to the round", () => {
    expect(nextLap(["b"], false, "a")).toEqual(["a", "b"]);
    expect(nextLap(["a"], false, "a")).toEqual(["a"]);
  });

  it("starts the round again from the member drawn when a new round began", () => {
    expect(nextLap(["a", "b", "c"], true, "b")).toEqual(["b"]);
  });
});

describe("memberDrawNote", () => {
  const base = { member: A, movies: 2, round: [A, B, C], excluded: [], restarted: false };

  it("says who came out, how many were in the round and how many movies they had", () => {
    expect(memberDrawNote(base)).toBe(
      "Estrazione del partecipante: è uscito «Anna», tra 3 persone ancora nel giro con la stessa probabilità. Il film è stato estratto tra i suoi 2 film.",
    );
    expect(memberDrawNote({ ...base, movies: 1, round: [A] })).toContain("1 persona");
    expect(memberDrawNote({ ...base, movies: 1 })).toContain("tra i suoi 1 film");
  });

  it("says when a new round began and who was taken out by hand", () => {
    const note = memberDrawNote({ ...base, restarted: true, excluded: ["Dario", "Elio"] });
    expect(note).toContain("Nuovo giro: erano già usciti tutti.");
    expect(note).toContain("Tolti a mano dall’estrazione: Dario, Elio.");
  });
});
