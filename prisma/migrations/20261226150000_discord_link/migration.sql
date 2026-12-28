-- Discord account linking: which Discord account a website user linked (optional).
ALTER TABLE "users" ADD COLUMN "discord_id" VARCHAR(32);
ALTER TABLE "users" ADD COLUMN "discord_name" VARCHAR(64);
ALTER TABLE "users" ADD COLUMN "discord_linked_at" TIMESTAMPTZ(3);
CREATE UNIQUE INDEX "users_discord_id_key" ON "users"("discord_id");
