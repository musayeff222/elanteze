ALTER TABLE "User" ADD COLUMN "testCredit" INTEGER NOT NULL DEFAULT 0 CHECK ("testCredit" >= 0),
ADD COLUMN "testBonus" INTEGER NOT NULL DEFAULT 0 CHECK ("testBonus" >= 0),
ADD COLUMN "adminMemo" TEXT, ADD COLUMN "blockReason" TEXT;
CREATE TABLE "PanelEntry" (
 "id" TEXT PRIMARY KEY, "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "kind" TEXT NOT NULL, "state" TEXT NOT NULL, "amount" INTEGER NOT NULL DEFAULT 0,
 "bonus" INTEGER NOT NULL DEFAULT 0, "description" TEXT NOT NULL, "actor" TEXT,
 "reference" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "PanelEntry_reference_key" ON "PanelEntry"("reference");
CREATE INDEX "PanelEntry_userId_createdAt_idx" ON "PanelEntry"("userId","createdAt");
CREATE INDEX "PanelEntry_kind_state_idx" ON "PanelEntry"("kind","state");
CREATE UNIQUE INDEX "PanelEntry_pending" ON "PanelEntry"("userId","kind") WHERE "state"='PENDING';
ALTER TABLE "User" ADD COLUMN "monthlyLimit" INTEGER;
ALTER TABLE "Category" ADD COLUMN "monthlyLimit" INTEGER, ADD COLUMN "durationDays" INTEGER;
