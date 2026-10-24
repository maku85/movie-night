CREATE TABLE "screening_ratings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"screening_id" uuid NOT NULL,
	"profile_id" uuid,
	"score" integer NOT NULL,
	"comment" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "screening_ratings_unique" UNIQUE("screening_id","profile_id"),
	CONSTRAINT "screening_ratings_score_range" CHECK ("screening_ratings"."score" BETWEEN 1 AND 5),
	CONSTRAINT "screening_ratings_comment_length" CHECK ("screening_ratings"."comment" IS NULL OR char_length("screening_ratings"."comment") BETWEEN 1 AND 280)
);
--> statement-breakpoint
ALTER TABLE "screening_ratings" ADD CONSTRAINT "screening_ratings_screening_id_screenings_id_fk" FOREIGN KEY ("screening_id") REFERENCES "public"."screenings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "screening_ratings" ADD CONSTRAINT "screening_ratings_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;