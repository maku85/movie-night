import { z } from "zod";
import { FEATURES, type Feature } from "@/lib/features";

const FIRST_DECADE = 1900;
const LAST_DECADE = 2020;

/**
 * A themed evening: the filters narrow the pool and the name is only a label. Every filter is
 * optional but at least one is needed. A movie matches when it has ANY of the genres and falls in
 * the decade. The maximum runtime is an option of each draw, not of the theme.
 */
export const themeSchema = z
  .strictObject({
    name: z.string().trim().min(1).max(60).optional(),
    genres: z
      .array(z.strictObject({ id: z.number().int().positive(), name: z.string().trim().min(1) }))
      .min(1)
      .max(5)
      .optional(),
    decade: z
      .number()
      .int()
      .min(FIRST_DECADE)
      .max(LAST_DECADE)
      .refine((year) => year % 10 === 0)
      .optional(),
  })
  .refine((theme) => theme.genres !== undefined || theme.decade !== undefined, {
    path: ["genres"],
    message: "Scegli almeno un filtro: un genere o un decennio.",
  });

export type Theme = z.infer<typeof themeSchema>;

/**
 * A theme read back from history (screening events, audit). Themes recorded before the runtime
 * left the theme still carry `maxRuntime`: it is dropped so the rest still reads.
 */
export const storedThemeSchema = z.preprocess((value) => {
  if (value === null || typeof value !== "object" || !("maxRuntime" in value)) {
    return value;
  }
  const { maxRuntime: _legacy, ...rest } = value as Record<string, unknown>;
  return rest;
}, themeSchema);

export const DEFAULT_VARIETY = { recentCount: 2, factor: 2 } as const;

/** How many recent evenings count (N) and how much more likely the others become (F). */
export const varietyConfigSchema = z.strictObject({
  recentCount: z.number().int().min(1).max(5).default(DEFAULT_VARIETY.recentCount),
  factor: z.number().int().min(2).max(4).default(DEFAULT_VARIETY.factor),
});

export type VarietyConfig = z.infer<typeof varietyConfigSchema>;

/**
 * The options of each feature, the only place that defines what `group_features.config` holds.
 * An unknown key is rejected rather than stored. The announced theme is written only by
 * `theme-service`, never through the generic feature route.
 */
/** The member drawn for the next evening, with the round they came out of. */
export const announcedMemberSchema = z.strictObject({
  member: z.strictObject({ id: z.string(), name: z.string() }),
  /** The members who were on the wheel. */
  round: z.array(z.strictObject({ id: z.string(), name: z.string() })),
  /** Names of the members the admin took out of this draw. */
  excluded: z.array(z.string()),
  /** True when this draw began a new round. */
  restarted: z.boolean(),
});

export const featureConfigSchemas = {
  ATTENDANCE: z.strictObject({}),
  RATINGS: z.strictObject({}),
  STATS: z.strictObject({}),
  THEME: z.strictObject({ nextTheme: themeSchema.optional() }),
  VARIETY: varietyConfigSchema,
  MEMBER_DRAW: z.strictObject({ nextMember: announcedMemberSchema.optional() }),
  ANONYMOUS_PROPOSALS: z.strictObject({}),
} satisfies Record<Feature, z.ZodType>;

export const featureParamSchema = z.enum(FEATURES);

export const setFeatureSchema = z
  .object({
    enabled: z.boolean().optional(),
    config: z.record(z.string(), z.unknown()).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: "Nothing to change" });
