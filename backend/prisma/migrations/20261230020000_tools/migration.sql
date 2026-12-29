ALTER TABLE "User" ADD COLUMN "storeSlug" TEXT, ADD COLUMN "vacation" BOOLEAN NOT NULL DEFAULT false, ADD COLUMN "muted" TEXT[] DEFAULT ARRAY[]::TEXT[], ADD COLUMN "suspendedUntil" TIMESTAMP(3), ADD COLUMN "reviewOnly" BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX "User_storeSlug_key" ON "User"("storeSlug");
ALTER TABLE "RefreshToken" ADD COLUMN "subscription" JSONB, ADD COLUMN "device" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Listing" ADD COLUMN "selfHidden" BOOLEAN NOT NULL DEFAULT false, ADD COLUMN "calls" INTEGER NOT NULL DEFAULT 0;
CREATE TABLE "Fingerprint" ("url" TEXT PRIMARY KEY, "digest" TEXT NOT NULL);
CREATE INDEX "Fingerprint_digest_idx" ON "Fingerprint"("digest");
CREATE TABLE "Team" ("store" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE, "member" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE, "edit" BOOLEAN NOT NULL DEFAULT false, PRIMARY KEY ("store","member"));
CREATE INDEX "Team_member_idx" ON "Team"("member");
CREATE TABLE "Daily" ("day" TEXT PRIMARY KEY, "visits" INTEGER NOT NULL DEFAULT 0);
