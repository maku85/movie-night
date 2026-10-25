ALTER TABLE "groups" ADD COLUMN "previous_slug" varchar(120);
--> statement-breakpoint
UPDATE "groups" SET "previous_slug" = "slug", "slug" = substr(md5(random()::text || "id"::text), 1, 8);
