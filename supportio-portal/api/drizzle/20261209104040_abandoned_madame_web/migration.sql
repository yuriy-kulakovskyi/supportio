CREATE TABLE "bottleneck" (
	"id" uuid PRIMARY KEY,
	"businessId" varchar(64) NOT NULL,
	"agentId" uuid NOT NULL,
	"callId" uuid NOT NULL,
	"problem" text NOT NULL,
	"resolution" text NOT NULL,
	"learnedAt" timestamp with time zone NOT NULL,
	"createdAt" timestamp with time zone NOT NULL,
	"deletedAt" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "bottleneck_business_learned_idx" ON "bottleneck" ("businessId","learnedAt" DESC NULLS LAST,"id" DESC NULLS LAST) WHERE "deletedAt" IS NULL;--> statement-breakpoint
ALTER TABLE "bottleneck" ADD CONSTRAINT "bottleneck_businessId_business_account_id_fkey" FOREIGN KEY ("businessId") REFERENCES "business_account"("id");--> statement-breakpoint
ALTER TABLE "bottleneck" ADD CONSTRAINT "bottleneck_agentId_agent_id_fkey" FOREIGN KEY ("agentId") REFERENCES "agent"("id");