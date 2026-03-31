-- CreateEnum
CREATE TYPE "ReferenceModule" AS ENUM ('MEASURING', 'SEGMENTATION', 'MPR');

-- CreateTable
CREATE TABLE "TestReference" (
    "id" TEXT NOT NULL,
    "moduleType" "ReferenceModule" NOT NULL,
    "testId" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "payloadJson" JSONB NOT NULL,
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TestReference_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TestReference_moduleType_testId_caseId_taskId_key" ON "TestReference"("moduleType", "testId", "caseId", "taskId");

-- CreateIndex
CREATE INDEX "TestReference_moduleType_testId_idx" ON "TestReference"("moduleType", "testId");

-- CreateIndex
CREATE INDEX "TestReference_createdByUserId_idx" ON "TestReference"("createdByUserId");

-- AddForeignKey
ALTER TABLE "TestReference" ADD CONSTRAINT "TestReference_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
