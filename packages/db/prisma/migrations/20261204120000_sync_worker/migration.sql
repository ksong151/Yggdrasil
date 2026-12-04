-- AlterTable
ALTER TABLE "Org" ADD COLUMN     "githubInstallationId" TEXT,
ADD COLUMN     "syncHash" TEXT,
ADD COLUMN     "syncedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "SyncSnapshot" (
    "orgId" TEXT NOT NULL,
    "repo" TEXT NOT NULL,
    "etag" TEXT,
    "treeSha" TEXT,
    "rulesVersion" INTEGER NOT NULL DEFAULT 0,
    "files" JSONB NOT NULL,
    "warnings" JSONB NOT NULL,

    CONSTRAINT "SyncSnapshot_pkey" PRIMARY KEY ("orgId","repo")
);

-- CreateTable
CREATE TABLE "SyncJob" (
    "id" TEXT NOT NULL,
    "installationId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "SyncJob_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SyncJob_status_createdAt_idx" ON "SyncJob"("status", "createdAt");

-- CreateIndex
CREATE INDEX "SyncJob_installationId_status_idx" ON "SyncJob"("installationId", "status");

-- AddForeignKey
ALTER TABLE "SyncSnapshot" ADD CONSTRAINT "SyncSnapshot_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org"("id") ON DELETE CASCADE ON UPDATE CASCADE;

