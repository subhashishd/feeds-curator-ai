-- CreateTable
CREATE TABLE "AnonymousUserMetrics" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "interests" TEXT[],
    "totalArticlesViewed" INTEGER NOT NULL DEFAULT 0,
    "totalFeedbackGiven" INTEGER NOT NULL DEFAULT 0,
    "sessionDurationSeconds" INTEGER,
    "convertedToUser" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AnonymousUserMetrics_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AnonymousUserMetrics_sessionId_key" ON "AnonymousUserMetrics"("sessionId");

-- CreateIndex
CREATE INDEX "AnonymousUserMetrics_sessionId_idx" ON "AnonymousUserMetrics"("sessionId");

-- CreateIndex
CREATE INDEX "AnonymousUserMetrics_createdAt_idx" ON "AnonymousUserMetrics"("createdAt");

-- CreateIndex
CREATE INDEX "AnonymousUserMetrics_convertedToUser_idx" ON "AnonymousUserMetrics"("convertedToUser");

-- AddForeignKey
ALTER TABLE "AnonymousUserMetrics" ADD CONSTRAINT "AnonymousUserMetrics_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "AnonymousSession"("sessionId") ON DELETE CASCADE ON UPDATE CASCADE;
