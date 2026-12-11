CREATE TABLE "publishable_key" (
	"id" uuid PRIMARY KEY,
	"businessId" varchar(64) NOT NULL,
	"key" varchar(64) NOT NULL UNIQUE,
	"allowedOrigins" jsonb NOT NULL,
	"createdAt" timestamp with time zone NOT NULL,
	"lastUsedAt" timestamp with time zone,
	"revokedAt" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "publishable_key_business_idx" ON "publishable_key" ("businessId");--> statement-breakpoint
ALTER TABLE "publishable_key" ADD CONSTRAINT "publishable_key_businessId_business_account_id_fkey" FOREIGN KEY ("businessId") REFERENCES "business_account"("id");