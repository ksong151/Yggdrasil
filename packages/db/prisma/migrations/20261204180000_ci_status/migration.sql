-- AlterTable
ALTER TABLE "SyncSnapshot" ADD COLUMN     "ciEtag" TEXT;

-- CreateTable
CREATE TABLE "Workflow" (
    "id" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "triggers" TEXT[],
    "jobs" TEXT[],
    "sourcePath" TEXT NOT NULL,

    CONSTRAINT "Workflow_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CiRun" (
    "orgId" TEXT NOT NULL,
    "repo" TEXT NOT NULL,
    "workflowPath" TEXT NOT NULL,
    "workflowName" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "runNumber" INTEGER NOT NULL,
    "status" TEXT NOT NULL,
    "conclusion" TEXT,
    "event" TEXT NOT NULL,
    "headSha" TEXT NOT NULL,
    "url" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CiRun_pkey" PRIMARY KEY ("orgId","repo","workflowPath")
);

-- CreateIndex
CREATE INDEX "Workflow_serviceId_idx" ON "Workflow"("serviceId");

-- AddForeignKey
ALTER TABLE "Workflow" ADD CONSTRAINT "Workflow_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CiRun" ADD CONSTRAINT "CiRun_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org"("id") ON DELETE CASCADE ON UPDATE CASCADE;

