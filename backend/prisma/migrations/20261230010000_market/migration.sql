ALTER TYPE "NotificationType" ADD VALUE 'ANNOUNCEMENT';
ALTER TYPE "NotificationType" ADD VALUE 'SUPPORT';
ALTER TABLE "User" ADD COLUMN "storeLogo" TEXT, ADD COLUMN "storeCover" TEXT,
 ADD COLUMN "storeHours" TEXT, ADD COLUMN "storeAbout" TEXT,
 ADD COLUMN "storePlan" TEXT NOT NULL DEFAULT 'Standart', ADD COLUMN "storeLimit" INTEGER,
 ADD COLUMN "storeFeatured" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Offer" ADD COLUMN "sellerTurn" BOOLEAN NOT NULL DEFAULT true,
 ADD COLUMN rounds JSONB NOT NULL DEFAULT '[]', ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;
CREATE TABLE "PublicPrice" (
 id TEXT PRIMARY KEY, "listingId" TEXT NOT NULL REFERENCES "Listing"(id) ON DELETE CASCADE ON UPDATE CASCADE,
 amount DECIMAL(12,2) NOT NULL,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX "PublicPrice_listingId_createdAt_idx" ON "PublicPrice"("listingId","createdAt");
INSERT INTO "PublicPrice"(id,"listingId",amount) SELECT gen_random_uuid()::text,id,"publishedPrice" FROM "Listing" WHERE "publishedPrice" IS NOT NULL;
CREATE FUNCTION market_price_log() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW."publishedPrice" IS NOT NULL AND (TG_OP='INSERT' OR NEW."publishedPrice" IS DISTINCT FROM OLD."publishedPrice") THEN
 INSERT INTO "PublicPrice"(id,"listingId",amount) VALUES(gen_random_uuid()::text,NEW.id,NEW."publishedPrice");
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER market_price_log AFTER INSERT OR UPDATE OF price,status,slug ON "Listing" FOR EACH ROW EXECUTE FUNCTION market_price_log();
CREATE TABLE "Draft" (id TEXT PRIMARY KEY,"userId" TEXT NOT NULL REFERENCES "User"(id) ON DELETE CASCADE ON UPDATE CASCADE,data JSONB NOT NULL,"updatedAt" TIMESTAMP(3) NOT NULL);
CREATE INDEX "Draft_userId_idx" ON "Draft"("userId");
CREATE TABLE "Block" ("ownerId" TEXT NOT NULL REFERENCES "User"(id) ON DELETE CASCADE ON UPDATE CASCADE,
 "targetId" TEXT NOT NULL REFERENCES "User"(id) ON DELETE CASCADE ON UPDATE CASCADE,PRIMARY KEY("ownerId","targetId"));
CREATE TABLE "Ticket" (id TEXT PRIMARY KEY,"userId" TEXT NOT NULL REFERENCES "User"(id) ON DELETE CASCADE ON UPDATE CASCADE,
 subject TEXT NOT NULL,body TEXT NOT NULL,answer TEXT,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,"updatedAt" TIMESTAMP(3) NOT NULL);
CREATE INDEX "Ticket_userId_idx" ON "Ticket"("userId");
