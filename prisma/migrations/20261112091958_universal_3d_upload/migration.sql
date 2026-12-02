-- AlterTable
ALTER TABLE "ProcessingJob" ADD COLUMN     "detectedFormat" TEXT,
ADD COLUMN     "detectedPath" TEXT,
ADD COLUMN     "sourceKind" TEXT;
