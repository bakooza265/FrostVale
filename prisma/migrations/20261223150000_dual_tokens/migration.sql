-- Two token kinds (free-to-play and pay-to-win): items can be marked as cosmetic-only.
ALTER TABLE "products" ADD COLUMN "cosmetic_only" BOOLEAN NOT NULL DEFAULT false;
