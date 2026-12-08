ALTER TABLE "knowledge_document" ADD COLUMN "deletedAt" timestamp with time zone;--> statement-breakpoint
DROP INDEX "knowledge_document_business_idx";--> statement-breakpoint
CREATE INDEX "knowledge_document_business_idx" ON "knowledge_document" ("businessId") WHERE "deletedAt" IS NULL;