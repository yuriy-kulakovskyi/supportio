CREATE TABLE "call" (
	"id" uuid PRIMARY KEY,
	"businessId" varchar(64) NOT NULL,
	"agentId" uuid NOT NULL,
	"vapiCallId" varchar(64) NOT NULL UNIQUE,
	"callerNumber" varchar(16) NOT NULL,
	"callerName" varchar(100),
	"calledAt" timestamp with time zone NOT NULL,
	"startedAt" timestamp with time zone,
	"endedAt" timestamp with time zone,
	"summary" text,
	"transcript" text,
	"transcriptTruncated" boolean NOT NULL,
	"createdAt" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "call_business_called_idx" ON "call" ("businessId","calledAt" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "bottleneck" ADD CONSTRAINT "bottleneck_callId_call_id_fkey" FOREIGN KEY ("callId") REFERENCES "call"("id");--> statement-breakpoint
ALTER TABLE "call" ADD CONSTRAINT "call_businessId_business_account_id_fkey" FOREIGN KEY ("businessId") REFERENCES "business_account"("id");--> statement-breakpoint
ALTER TABLE "call" ADD CONSTRAINT "call_agentId_agent_id_fkey" FOREIGN KEY ("agentId") REFERENCES "agent"("id");