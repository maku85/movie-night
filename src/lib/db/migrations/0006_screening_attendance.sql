CREATE TYPE "public"."attendance_status" AS ENUM('YES', 'NO', 'MAYBE');--> statement-breakpoint
CREATE TABLE "screening_attendance" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"screening_id" uuid NOT NULL,
	"profile_id" uuid NOT NULL,
	"status" "attendance_status" NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "screening_attendance_unique" UNIQUE("screening_id","profile_id")
);
--> statement-breakpoint
ALTER TABLE "screening_attendance" ADD CONSTRAINT "screening_attendance_screening_id_screenings_id_fk" FOREIGN KEY ("screening_id") REFERENCES "public"."screenings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "screening_attendance" ADD CONSTRAINT "screening_attendance_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;