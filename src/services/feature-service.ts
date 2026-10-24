import { and, eq } from "drizzle-orm";
import { groupFeatures } from "@/lib/db/schema";
import { lockGroup, withTransaction } from "@/lib/db/transaction";
import type { Database } from "@/lib/db/types";
import { DomainError } from "@/lib/errors";
import { dependentsOf, FEATURE_INFO, FEATURES, type Feature } from "@/lib/features";
import { featureConfigSchemas } from "@/lib/validation/features";
import { recordAudit } from "./audit-service";
import { type Actor, assertAdmin, assertMember } from "./authorization";

export type FeatureState = { enabled: boolean; config: Record<string, unknown> };

export type FeatureStates = Record<Feature, FeatureState>;

const OFF: FeatureState = { enabled: false, config: {} };

function toConfig(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

async function loadStates(db: Database, groupId: string): Promise<FeatureStates> {
  const rows = await db.select().from(groupFeatures).where(eq(groupFeatures.groupId, groupId));
  const states = Object.fromEntries(FEATURES.map((feature) => [feature, OFF])) as FeatureStates;
  for (const row of rows) {
    states[row.feature] = { enabled: row.enabled, config: toConfig(row.config) };
  }
  return states;
}

/** Every feature with its state; a feature with no row is off. Any member can read it. */
export async function getFeatureStates(db: Database, actor: Actor): Promise<FeatureStates> {
  await assertMember(db, actor);
  return loadStates(db, actor.groupId);
}

export async function isFeatureEnabled(
  db: Database,
  groupId: string,
  feature: Feature,
): Promise<boolean> {
  const [row] = await db
    .select({ enabled: groupFeatures.enabled })
    .from(groupFeatures)
    .where(and(eq(groupFeatures.groupId, groupId), eq(groupFeatures.feature, feature)))
    .limit(1);
  return row?.enabled ?? false;
}

/**
 * Hiding a button is not enough: every service of a feature calls this first. Inside a
 * transaction, call it after `lockGroup` so that switching the feature off cannot slip in
 * between the check and the write.
 */
export async function assertFeatureEnabled(
  db: Database,
  groupId: string,
  feature: Feature,
): Promise<void> {
  if (!(await isFeatureEnabled(db, groupId, feature))) {
    throw new DomainError("FEATURE_DISABLED", "This feature is not enabled", { feature });
  }
}

/**
 * Turns a feature on or off and changes its options. Turning a feature off keeps its data. A
 * feature cannot be on while one it requires is off, so the dependencies are checked under the
 * group lock.
 */
export async function setFeature(
  db: Database,
  actor: Actor,
  feature: Feature,
  change: { enabled?: boolean; config?: Record<string, unknown> },
): Promise<FeatureState> {
  await assertAdmin(db, actor);
  if (feature === "THEME" && change.config !== undefined) {
    // The announced theme has its own rules (no active screening, its own audit entries).
    throw new DomainError("VALIDATION_ERROR", "Use the theme endpoint to change the theme");
  }
  const config = change.config === undefined ? undefined : parseConfig(feature, change.config);

  return withTransaction(db, async (tx) => {
    await lockGroup(tx, actor.groupId);
    await assertAdmin(tx, actor);

    const states = await loadStates(tx, actor.groupId);
    const before = states[feature];
    const after: FeatureState = {
      enabled: change.enabled ?? before.enabled,
      config: config ?? before.config,
    };

    if (after.enabled) {
      const missing = FEATURE_INFO[feature].requires.filter((other) => !states[other].enabled);
      if (missing.length > 0) {
        throw new DomainError("FEATURE_DEPENDENCY", "A required feature is off", {
          feature,
          requires: missing,
        });
      }
    } else {
      const blocking = dependentsOf(feature).filter((other) => states[other].enabled);
      if (blocking.length > 0) {
        throw new DomainError("FEATURE_DEPENDENCY", "Another feature needs this one", {
          feature,
          neededBy: blocking,
        });
      }
    }

    const enabledChanged = before.enabled !== after.enabled;
    const configChanged = JSON.stringify(before.config) !== JSON.stringify(after.config);
    if (!enabledChanged && !configChanged) {
      return before;
    }

    await tx
      .insert(groupFeatures)
      .values({
        groupId: actor.groupId,
        feature,
        enabled: after.enabled,
        config: after.config,
        updatedBy: actor.profileId,
      })
      .onConflictDoUpdate({
        target: [groupFeatures.groupId, groupFeatures.feature],
        set: { enabled: after.enabled, config: after.config, updatedBy: actor.profileId },
      });
    await recordAudit(tx, {
      groupId: actor.groupId,
      actorProfileId: actor.profileId,
      action: enabledChanged
        ? after.enabled
          ? "feature.enabled"
          : "feature.disabled"
        : "feature.configured",
      entityType: "group_feature",
      details: { feature },
    });
    return after;
  });
}

function parseConfig(feature: Feature, config: Record<string, unknown>): Record<string, unknown> {
  const parsed = featureConfigSchemas[feature].safeParse(config);
  if (!parsed.success) {
    throw new DomainError("VALIDATION_ERROR", "Invalid options for this feature");
  }
  return parsed.data as Record<string, unknown>;
}
