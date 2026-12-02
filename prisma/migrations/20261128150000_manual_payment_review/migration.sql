-- AlterTable
ALTER TABLE "Payment" ADD COLUMN "method" TEXT NOT NULL DEFAULT 'GATEWAY';
ALTER TABLE "Payment" ADD COLUMN "proofUrl" TEXT;
ALTER TABLE "Payment" ADD COLUMN "reviewedBy" TEXT;
ALTER TABLE "Payment" ADD COLUMN "reviewedAt" TIMESTAMP(3);
ALTER TABLE "Payment" ADD COLUMN "reviewNote" TEXT;

-- CreateIndex
CREATE INDEX "Payment_reviewedBy_idx" ON "Payment"("reviewedBy");

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_reviewedBy_fkey" FOREIGN KEY ("reviewedBy") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
