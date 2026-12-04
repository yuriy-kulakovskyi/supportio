CREATE TABLE "business_account" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"name" varchar(255) NOT NULL,
	"email" varchar(254) NOT NULL UNIQUE
);
