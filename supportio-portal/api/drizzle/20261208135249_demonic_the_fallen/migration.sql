CREATE TABLE "caller_profile" (
	"id" uuid PRIMARY KEY,
	"businessId" varchar(64) NOT NULL,
	"phoneNumber" varchar(16) NOT NULL,
	"name" varchar(255),
	"callsCount" integer NOT NULL,
	"lastCallAt" timestamp with time zone,
	"createdAt" timestamp with time zone NOT NULL,
	"updatedAt" timestamp with time zone NOT NULL,
	"deletedAt" timestamp with time zone
);
--> statement-breakpoint
CREATE UNIQUE INDEX "caller_profile_business_phone_number_idx" ON "caller_profile" ("businessId","phoneNumber") WHERE "deletedAt" IS NULL;--> statement-breakpoint
ALTER TABLE "caller_profile" ADD CONSTRAINT "caller_profile_businessId_business_account_id_fkey" FOREIGN KEY ("businessId") REFERENCES "business_account"("id");