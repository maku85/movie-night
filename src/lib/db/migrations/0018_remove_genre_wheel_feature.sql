DELETE FROM "group_features" WHERE "feature" = 'GENRE_WHEEL';--> statement-breakpoint
ALTER TABLE "group_features" ALTER COLUMN "feature" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."group_feature";--> statement-breakpoint
CREATE TYPE "public"."group_feature" AS ENUM('ATTENDANCE', 'RATINGS', 'STATS', 'THEME', 'VARIETY', 'MEMBER_DRAW', 'CATALOG_SWIPE', 'ANONYMOUS_PROPOSALS');--> statement-breakpoint
ALTER TABLE "group_features" ALTER COLUMN "feature" SET DATA TYPE "public"."group_feature" USING "feature"::"public"."group_feature";