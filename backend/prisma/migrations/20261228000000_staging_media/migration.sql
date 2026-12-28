CREATE TABLE "StagingUpload" (
  "name" TEXT NOT NULL,
  "data" BYTEA NOT NULL,
  "contentType" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StagingUpload_pkey" PRIMARY KEY ("name")
);
