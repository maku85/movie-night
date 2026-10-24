import { z } from "zod";
import { FEATURES, type Feature } from "@/lib/features";

/**
 * The options of each feature, the only place that defines what `group_features.config` holds.
 * No feature has options yet; an unknown key is rejected rather than stored.
 */
export const featureConfigSchemas = {
  ATTENDANCE: z.strictObject({}),
  RATINGS: z.strictObject({}),
  STATS: z.strictObject({}),
} satisfies Record<Feature, z.ZodType>;

export const featureParamSchema = z.enum(FEATURES);

export const setFeatureSchema = z
  .object({
    enabled: z.boolean().optional(),
    config: z.record(z.string(), z.unknown()).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: "Nothing to change" });
