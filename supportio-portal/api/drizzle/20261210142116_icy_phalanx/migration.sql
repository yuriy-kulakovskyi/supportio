CREATE TABLE "shared_component" (
	"id" uuid PRIMARY KEY,
	"businessId" varchar(64) NOT NULL,
	"publicId" varchar(32) NOT NULL UNIQUE,
	"phoneNumberId" uuid NOT NULL,
	"label" varchar(40),
	"createdAt" timestamp with time zone NOT NULL,
	"updatedAt" timestamp with time zone NOT NULL,
	"revokedAt" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "shared_component_business_idx" ON "shared_component" ("businessId") WHERE "revokedAt" IS NULL;--> statement-breakpoint
ALTER TABLE "shared_component" ADD CONSTRAINT "shared_component_businessId_business_account_id_fkey" FOREIGN KEY ("businessId") REFERENCES "business_account"("id");--> statement-breakpoint
ALTER TABLE "shared_component" ADD CONSTRAINT "shared_component_phoneNumberId_phone_number_id_fkey" FOREIGN KEY ("phoneNumberId") REFERENCES "phone_number"("id");