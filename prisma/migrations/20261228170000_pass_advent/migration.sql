-- Reward stars, the reward pass (tiers unlocked with stars) and the advent calendar.
CREATE TABLE "star_entries" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "mc_account_id" UUID NOT NULL,
    "amount" INTEGER NOT NULL,
    "source" VARCHAR(16) NOT NULL,
    "reason" VARCHAR(120),
    "idempotency_key" VARCHAR(128) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "star_entries_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "star_entries_idempotency_key_key" ON "star_entries"("idempotency_key");
CREATE INDEX "star_entries_mc_account_id_idx" ON "star_entries"("mc_account_id");

CREATE TABLE "pass_tiers" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "level" INTEGER NOT NULL,
    "stars" INTEGER NOT NULL,
    "label" VARCHAR(60) NOT NULL,
    "kind" VARCHAR(8) NOT NULL DEFAULT 'TOKENS',
    "tokens" INTEGER NOT NULL DEFAULT 0,
    "event_slug" VARCHAR(32),
    "commands" TEXT[],
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "pass_tiers_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "pass_tiers_level_key" ON "pass_tiers"("level");

CREATE TABLE "pass_claims" (
    "mc_account_id" UUID NOT NULL,
    "tier_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "pass_claims_pkey" PRIMARY KEY ("mc_account_id","tier_id")
);

CREATE TABLE "advent_doors" (
    "day" INTEGER NOT NULL,
    "label" VARCHAR(60) NOT NULL,
    "kind" VARCHAR(8) NOT NULL DEFAULT 'TOKENS',
    "tokens" INTEGER NOT NULL DEFAULT 0,
    "event_slug" VARCHAR(32),
    "commands" TEXT[],
    CONSTRAINT "advent_doors_pkey" PRIMARY KEY ("day")
);

CREATE TABLE "advent_opens" (
    "calendar" VARCHAR(10) NOT NULL,
    "mc_account_id" UUID NOT NULL,
    "day" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "advent_opens_pkey" PRIMARY KEY ("calendar","mc_account_id","day")
);

ALTER TABLE "star_entries" ADD CONSTRAINT "star_entries_mc_account_id_fkey" FOREIGN KEY ("mc_account_id") REFERENCES "minecraft_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "pass_claims" ADD CONSTRAINT "pass_claims_mc_account_id_fkey" FOREIGN KEY ("mc_account_id") REFERENCES "minecraft_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "pass_claims" ADD CONSTRAINT "pass_claims_tier_id_fkey" FOREIGN KEY ("tier_id") REFERENCES "pass_tiers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "advent_opens" ADD CONSTRAINT "advent_opens_mc_account_id_fkey" FOREIGN KEY ("mc_account_id") REFERENCES "minecraft_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
