CREATE TABLE "phone_number" (
	"id" uuid PRIMARY KEY,
	"businessId" varchar(64) NOT NULL,
	"number" varchar(16) NOT NULL,
	"twilioSid" varchar(64) NOT NULL UNIQUE,
	"vapiPhoneNumberId" varchar(64) NOT NULL,
	"rentedAt" timestamp NOT NULL,
	"createdAt" timestamp NOT NULL,
	"releasedAt" timestamp
);
--> statement-breakpoint
CREATE UNIQUE INDEX "phone_number_active_number_idx" ON "phone_number" ("number") WHERE "releasedAt" IS NULL;--> statement-breakpoint
CREATE INDEX "phone_number_business_idx" ON "phone_number" ("businessId");--> statement-breakpoint
ALTER TABLE "phone_number" ADD CONSTRAINT "phone_number_businessId_business_account_id_fkey" FOREIGN KEY ("businessId") REFERENCES "business_account"("id");