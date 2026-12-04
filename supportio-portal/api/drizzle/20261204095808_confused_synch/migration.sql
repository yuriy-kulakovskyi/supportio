ALTER TABLE "business_account" ALTER COLUMN "id" SET DATA TYPE varchar(64) USING "id"::varchar(64);--> statement-breakpoint
ALTER TABLE "business_account" ALTER COLUMN "id" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "business_account" ALTER COLUMN "name" DROP NOT NULL;