ALTER TABLE "User" ADD COLUMN "storeName" TEXT, ADD COLUMN "trustedSeller" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Listing" ADD COLUMN "promotion" TEXT, ADD COLUMN "promotionUntil" TIMESTAMP(3), ADD COLUMN "requestedPromotion" TEXT, ADD COLUMN "bumpedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
UPDATE "Listing" SET "bumpedAt"="createdAt";
