-- Sneak peek / update clips (links to videos) that visitors can watch on /clips.
CREATE TABLE "clips" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "kind" VARCHAR(12) NOT NULL DEFAULT 'SNEAK_PEEK',
    "title" VARCHAR(100) NOT NULL,
    "description" VARCHAR(1000),
    "url" VARCHAR(500) NOT NULL,
    "version_tag" VARCHAR(32),
    "published" BOOLEAN NOT NULL DEFAULT true,
    "pinned" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "clips_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "clips_created_at_idx" ON "clips"("created_at" DESC);
