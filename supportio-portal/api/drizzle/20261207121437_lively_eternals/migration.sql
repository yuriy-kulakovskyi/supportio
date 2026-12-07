CREATE TABLE "agent" (
	"id" uuid PRIMARY KEY,
	"businessId" varchar(64) NOT NULL,
	"phoneNumberId" uuid NOT NULL,
	"name" varchar(255) NOT NULL,
	"description" text,
	"systemPrompt" text NOT NULL,
	"greeting" text,
	"voice" varchar(128) NOT NULL,
	"language" varchar(16) NOT NULL,
	"maxCallDuration" integer NOT NULL,
	"isActive" boolean NOT NULL,
	"vapiAssistantId" varchar(64) UNIQUE,
	"syncStatus" varchar(16) NOT NULL,
	"createdAt" timestamp with time zone NOT NULL,
	"updatedAt" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "agent_phone_number_idx" ON "agent" ("phoneNumberId");--> statement-breakpoint
CREATE INDEX "agent_business_idx" ON "agent" ("businessId");--> statement-breakpoint
ALTER TABLE "agent" ADD CONSTRAINT "agent_businessId_business_account_id_fkey" FOREIGN KEY ("businessId") REFERENCES "business_account"("id");--> statement-breakpoint
ALTER TABLE "agent" ADD CONSTRAINT "agent_phoneNumberId_phone_number_id_fkey" FOREIGN KEY ("phoneNumberId") REFERENCES "phone_number"("id");