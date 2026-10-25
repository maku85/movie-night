import { describe, expect, it } from "vitest";
import { visibleProposers } from "@/lib/proposers";

const anna = { profileId: "a", displayName: "Anna" };
const marco = { profileId: "m", displayName: "Marco" };

describe("visibleProposers", () => {
  it("names everyone when proposals are not anonymous", () => {
    expect(visibleProposers([anna, marco], { anonymous: false, viewerProfileId: "a" })).toEqual({
      proposers: [anna, marco],
      hiddenProposers: 0,
    });
  });

  it("keeps only the viewer's own name and counts the others", () => {
    expect(visibleProposers([anna, marco], { anonymous: true, viewerProfileId: "a" })).toEqual({
      proposers: [anna],
      hiddenProposers: 1,
    });
    expect(visibleProposers([anna, marco], { anonymous: true, viewerProfileId: "x" })).toEqual({
      proposers: [],
      hiddenProposers: 2,
    });
  });

  it("hides every name when the viewer is unknown", () => {
    expect(visibleProposers([anna], { anonymous: true, viewerProfileId: undefined })).toEqual({
      proposers: [],
      hiddenProposers: 1,
    });
  });

  it("names the proposers of the current screening's movie", () => {
    expect(
      visibleProposers([anna, marco], {
        anonymous: true,
        viewerProfileId: "x",
        availability: "ACTIVE",
      }),
    ).toEqual({ proposers: [anna, marco], hiddenProposers: 0 });
  });
});
