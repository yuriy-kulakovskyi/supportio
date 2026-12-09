CREATE TABLE "processed_message" (
	"eventId" uuid PRIMARY KEY,
	"type" varchar(64) NOT NULL,
	"processedAt" timestamp with time zone NOT NULL
);
