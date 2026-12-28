-- Room for colour tags: visible limits stay the same (checked in code), the columns hold what the tags need too.
ALTER TABLE "categories" ALTER COLUMN "name" TYPE VARCHAR(512);
ALTER TABLE "categories" ALTER COLUMN "description" TYPE VARCHAR(2000);
ALTER TABLE "products" ALTER COLUMN "name" TYPE VARCHAR(512);
ALTER TABLE "products" ALTER COLUMN "description" TYPE VARCHAR(16000);
ALTER TABLE "purchases" ALTER COLUMN "product_name" TYPE VARCHAR(512);
ALTER TABLE "ranks" ALTER COLUMN "display_name" TYPE VARCHAR(1000);
ALTER TABLE "web_ranks" ALTER COLUMN "display" TYPE VARCHAR(1000);
ALTER TABLE "announcements" ALTER COLUMN "text" TYPE VARCHAR(2400);
