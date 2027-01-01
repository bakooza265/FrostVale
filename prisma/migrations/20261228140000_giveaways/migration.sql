-- Giveaways: an admin starts one, players enter on the website, winners are drawn at the end time (or by the admin) and paid in tokens.
CREATE TABLE "giveaways" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "title" VARCHAR(80) NOT NULL,
    "description" VARCHAR(500),
    "prize_text" VARCHAR(120),
    "event_id" UUID,
    "amount" INTEGER NOT NULL DEFAULT 0,
    "winners" INTEGER NOT NULL DEFAULT 1,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "status" VARCHAR(12) NOT NULL DEFAULT 'OPEN',
    "created_by" VARCHAR(64),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "drawn_at" TIMESTAMPTZ(3),

    CONSTRAINT "giveaways_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "giveaways_status_ends_at_idx" ON "giveaways"("status", "ends_at");

CREATE TABLE "giveaway_entries" (
    "giveaway_id" UUID NOT NULL,
    "mc_account_id" UUID NOT NULL,
    "won" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "giveaway_entries_pkey" PRIMARY KEY ("giveaway_id","mc_account_id")
);

ALTER TABLE "giveaways" ADD CONSTRAINT "giveaways_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "shop_events"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "giveaway_entries" ADD CONSTRAINT "giveaway_entries_giveaway_id_fkey" FOREIGN KEY ("giveaway_id") REFERENCES "giveaways"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "giveaway_entries" ADD CONSTRAINT "giveaway_entries_mc_account_id_fkey" FOREIGN KEY ("mc_account_id") REFERENCES "minecraft_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
