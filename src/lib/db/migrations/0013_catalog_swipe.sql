ALTER TYPE "public"."group_feature" ADD VALUE 'CATALOG_SWIPE';--> statement-breakpoint
CREATE TABLE "watchlist_dismissals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"profile_id" uuid NOT NULL,
	"movie_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "watchlist_dismissals_unique" UNIQUE("group_id","profile_id","movie_id")
);
--> statement-breakpoint
ALTER TABLE "watchlist_dismissals" ADD CONSTRAINT "watchlist_dismissals_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "watchlist_dismissals" ADD CONSTRAINT "watchlist_dismissals_movie_id_movies_id_fk" FOREIGN KEY ("movie_id") REFERENCES "public"."movies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "watchlist_dismissals" ADD CONSTRAINT "watchlist_dismissals_membership_fk" FOREIGN KEY ("group_id","profile_id") REFERENCES "public"."memberships"("group_id","profile_id") ON DELETE cascade ON UPDATE no action;