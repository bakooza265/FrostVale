-- Account linking for Discord, Google and custom providers (replaces the three discord columns on users).
CREATE TABLE "linked_accounts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "provider" VARCHAR(16) NOT NULL,
    "external_id" VARCHAR(64) NOT NULL,
    "name" VARCHAR(64) NOT NULL,
    "linked_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "linked_accounts_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "linked_accounts_provider_external_id_key" ON "linked_accounts"("provider", "external_id");
CREATE UNIQUE INDEX "linked_accounts_user_id_provider_key" ON "linked_accounts"("user_id", "provider");
ALTER TABLE "linked_accounts" ADD CONSTRAINT "linked_accounts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- keep every Discord link made with 6.53.1
INSERT INTO "linked_accounts" ("user_id", "provider", "external_id", "name", "linked_at")
SELECT "id", 'discord', "discord_id", COALESCE("discord_name", "discord_id"), COALESCE("discord_linked_at", CURRENT_TIMESTAMP) FROM "users" WHERE "discord_id" IS NOT NULL;

DROP INDEX IF EXISTS "users_discord_id_key";
ALTER TABLE "users" DROP COLUMN "discord_id", DROP COLUMN "discord_name", DROP COLUMN "discord_linked_at";
