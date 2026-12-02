-- Primary preview control: which media the storefront renders per asset.
--
-- AUTO  = derived (3D model when ready, else first gallery image)
-- MODEL = pinned converted GLB
-- IMAGE = pinned gallery image (primaryPreviewImageId)
--
-- The image reference is a real FK so deleting the image falls back to AUTO
-- media instead of leaving a dangling id behind.

-- CreateEnum
CREATE TYPE "PrimaryPreviewType" AS ENUM ('AUTO', 'MODEL', 'IMAGE');

-- AlterTable
ALTER TABLE "Asset"
  ADD COLUMN "primaryPreviewType" "PrimaryPreviewType" NOT NULL DEFAULT 'AUTO',
  ADD COLUMN "primaryPreviewImageId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Asset_primaryPreviewImageId_key" ON "Asset"("primaryPreviewImageId");

-- AddForeignKey
ALTER TABLE "Asset"
  ADD CONSTRAINT "Asset_primaryPreviewImageId_fkey"
  FOREIGN KEY ("primaryPreviewImageId") REFERENCES "AssetImage"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
