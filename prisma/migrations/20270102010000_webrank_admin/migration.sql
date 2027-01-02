-- A website rank can count as admin: its owners get the website admin powers.
ALTER TABLE "web_ranks" ADD COLUMN "admin" BOOLEAN NOT NULL DEFAULT false;
