CREATE TABLE "outbox_message" (
	"id" uuid PRIMARY KEY,
	"type" varchar(64) NOT NULL,
	"version" integer NOT NULL,
	"payload" jsonb NOT NULL,
	"secrets" jsonb,
	"occurredAt" timestamp with time zone NOT NULL,
	"createdAt" timestamp with time zone NOT NULL,
	"status" varchar(16) NOT NULL,
	"attempts" integer NOT NULL,
	"availableAt" timestamp with time zone NOT NULL,
	"lockedUntil" timestamp with time zone,
	"lastError" text,
	"sentAt" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "outbox_message_pending_idx" ON "outbox_message" ("availableAt") WHERE "status" = 'pending';