CREATE TABLE "StoreFollow" (
  "followerId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "storeId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("followerId", "storeId"),
  CHECK ("followerId" <> "storeId")
);
CREATE INDEX "StoreFollow_storeId_idx" ON "StoreFollow"("storeId");
