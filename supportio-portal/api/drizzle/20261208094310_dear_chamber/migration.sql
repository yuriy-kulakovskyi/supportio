CREATE TABLE "knowledge_document" (
	"id" uuid PRIMARY KEY,
	"businessId" varchar(64) NOT NULL,
	"title" varchar(255) NOT NULL,
	"content" text NOT NULL,
	"source" varchar(255),
	"createdAt" timestamp with time zone NOT NULL,
	"updatedAt" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "knowledge_document_business_idx" ON "knowledge_document" ("businessId");--> statement-breakpoint
ALTER TABLE "knowledge_document" ADD CONSTRAINT "knowledge_document_businessId_business_account_id_fkey" FOREIGN KEY ("businessId") REFERENCES "business_account"("id");