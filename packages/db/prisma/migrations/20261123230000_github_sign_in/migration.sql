-- AlterTable
ALTER TABLE "Org" ADD COLUMN     "githubOrgId" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "githubId" TEXT,
ADD COLUMN     "githubLogin" TEXT,
ALTER COLUMN "email" DROP NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "Org_githubOrgId_key" ON "Org"("githubOrgId");

-- CreateIndex
CREATE UNIQUE INDEX "User_githubId_key" ON "User"("githubId");

