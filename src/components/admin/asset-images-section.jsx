"use client";

import { useState } from "react";

import { AssetImageUpload } from "./asset-image-upload";
import { T } from "@/components/t";

/**
 * Gallery island for the asset edit form.
 *
 * Uploads and deletions hit their own endpoints (media storage is immediate —
 * a file either landed in the bucket or it did not, and pretending otherwise
 * would lie to the admin). What the gallery no longer does is decide which
 * image the storefront leads with; that lives in Preview Control and is
 * committed by Save Changes.
 *
 * When the parent owns the list (`images` prop) we stay controlled so Preview
 * Control can see a freshly uploaded image immediately; otherwise we keep local
 * state for standalone use.
 */
export function AssetImagesSection({ assetId, initialImages, images: controlled, onImagesChange }) {
  const [localImages, setLocalImages] = useState(initialImages ?? []);
  const isControlled = controlled !== undefined;
  const images = isControlled ? controlled : localImages;

  function handleChange(next) {
    if (!isControlled) setLocalImages(next);
    onImagesChange?.(next);
  }

  return (
    <div>
      <p className="sr-only">
        <T k="admin.image.subtitle" />
      </p>
      <AssetImageUpload assetId={assetId} images={images} onImagesChange={handleChange} />
    </div>
  );
}
