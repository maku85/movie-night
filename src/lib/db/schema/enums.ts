import { pgEnum } from "drizzle-orm/pg-core";

export const memberRole = pgEnum("member_role", ["ADMIN", "MEMBER"]);

export const selectionMethod = pgEnum("selection_method", ["WEIGHTED", "UNIFORM", "ADMIN_CHOICE"]);

export const screeningStatus = pgEnum("screening_status", [
  "SELECTED",
  "POSTPONED",
  "WATCHED",
  "CANCELLED",
]);

export const selectionSource = pgEnum("selection_source", ["MANUAL", "ADMIN"]);

export const selectionRunStatus = pgEnum("selection_run_status", [
  "STARTED",
  "COMPLETED",
  "SKIPPED",
  "FAILED",
]);

export const groupFeature = pgEnum("group_feature", [
  "ATTENDANCE",
  "RATINGS",
  "STATS",
  "THEME",
  "VARIETY",
  "GENRE_WHEEL",
  "MEMBER_DRAW",
  "CATALOG_SWIPE",
  "ANONYMOUS_PROPOSALS",
]);

export const attendanceStatus = pgEnum("attendance_status", ["YES", "NO", "MAYBE"]);
