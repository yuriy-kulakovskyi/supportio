ALTER TABLE "agent" ADD COLUMN "deletedAt" timestamp with time zone;--> statement-breakpoint
DROP INDEX "agent_phone_number_idx";--> statement-breakpoint
CREATE UNIQUE INDEX "agent_phone_number_idx" ON "agent" ("phoneNumberId") WHERE "deletedAt" IS NULL;