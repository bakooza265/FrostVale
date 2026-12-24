-- Admin-created accounts with an unknown player name, and the admin permission to use colour codes in a display name.
ALTER TABLE "users" ADD COLUMN "name_pending" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "users" ADD COLUMN "color_name_ok" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "users" ALTER COLUMN "display_name" TYPE VARCHAR(400);
