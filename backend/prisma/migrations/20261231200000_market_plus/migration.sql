ALTER TABLE "Listing" ADD COLUMN "reservedUntil" TIMESTAMP(3);
ALTER TABLE "Category" ADD COLUMN "testFee" INTEGER NOT NULL DEFAULT 0 CHECK ("testFee" BETWEEN 0 AND 100000);
ALTER TABLE "Banner" ADD COLUMN "citySlug" TEXT, ADD COLUMN "categorySlug" TEXT;
CREATE UNIQUE INDEX "pass_expiry_notice" ON "AuditLog" ("entityId") WHERE action='PASS_EXPIRING';
