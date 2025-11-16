-- AlterTable
ALTER TABLE "AnonymousUserMetrics" ADD COLUMN     "clerkId" TEXT,
ADD COLUMN     "convertedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "AnonymousUserMetrics_clerkId_idx" ON "AnonymousUserMetrics"("clerkId");
