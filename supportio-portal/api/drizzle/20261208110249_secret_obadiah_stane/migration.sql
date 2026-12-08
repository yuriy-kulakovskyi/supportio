CREATE TABLE "knowledge_snapshot" (
	"businessId" varchar(64) PRIMARY KEY,
	"requestedAt" timestamp with time zone NOT NULL,
	"lastSnapshotAt" timestamp with time zone,
	"lastError" text,
	"createdAt" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "knowledge_snapshot" ADD CONSTRAINT "knowledge_snapshot_businessId_business_account_id_fkey" FOREIGN KEY ("businessId") REFERENCES "business_account"("id");