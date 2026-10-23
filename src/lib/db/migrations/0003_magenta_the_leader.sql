ALTER TABLE "profiles" ADD COLUMN "username" varchar(20);--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "auth_email" text;--> statement-breakpoint
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_username_unique" UNIQUE("username");