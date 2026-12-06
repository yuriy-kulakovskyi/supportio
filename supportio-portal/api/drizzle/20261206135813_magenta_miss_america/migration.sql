ALTER TABLE "business_account" ALTER COLUMN "createdAt" SET DATA TYPE timestamp with time zone USING "createdAt" AT TIME ZONE 'UTC';--> statement-breakpoint
ALTER TABLE "phone_number" ALTER COLUMN "rentedAt" SET DATA TYPE timestamp with time zone USING "rentedAt" AT TIME ZONE 'UTC';--> statement-breakpoint
ALTER TABLE "phone_number" ALTER COLUMN "createdAt" SET DATA TYPE timestamp with time zone USING "createdAt" AT TIME ZONE 'UTC';--> statement-breakpoint
ALTER TABLE "phone_number" ALTER COLUMN "releasedAt" SET DATA TYPE timestamp with time zone USING "releasedAt" AT TIME ZONE 'UTC';