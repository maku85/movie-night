CREATE TABLE "evening_attendance" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"profile_id" uuid NOT NULL,
	"scheduled_for" timestamp with time zone NOT NULL,
	"status" "attendance_status" NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "evening_attendance_unique" UNIQUE("group_id","profile_id")
);
--> statement-breakpoint
ALTER TABLE "evening_attendance" ADD CONSTRAINT "evening_attendance_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evening_attendance" ADD CONSTRAINT "evening_attendance_membership_fk" FOREIGN KEY ("group_id","profile_id") REFERENCES "public"."memberships"("group_id","profile_id") ON DELETE cascade ON UPDATE no action;