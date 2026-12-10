CREATE TABLE "api_key" (
	"id" uuid PRIMARY KEY,
	"businessId" varchar(64) NOT NULL,
	"secretHash" varchar(64) NOT NULL UNIQUE,
	"scopes" jsonb NOT NULL,
	"createdAt" timestamp with time zone NOT NULL,
	"lastUsedAt" timestamp with time zone,
	"revokedAt" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "api_key_business_idx" ON "api_key" ("businessId");--> statement-breakpoint
ALTER TABLE "api_key" ADD CONSTRAINT "api_key_businessId_business_account_id_fkey" FOREIGN KEY ("businessId") REFERENCES "business_account"("id");