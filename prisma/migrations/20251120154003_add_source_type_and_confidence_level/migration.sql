-- AlterTable
ALTER TABLE "Article" ADD COLUMN     "confidenceLevel" DOUBLE PRECISION DEFAULT 1.0,
ADD COLUMN     "sourceType" TEXT DEFAULT 'database';
