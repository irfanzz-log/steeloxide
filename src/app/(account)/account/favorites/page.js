import { Suspense } from "react";
import { FavoritesGrid, FavoritesGridSkeleton } from "@/components/account/favorites-grid";

export const metadata = { title: "Favorites" };

export default function FavoritesPage() {
  return (
    <div className="space-y-4">
      <Suspense fallback={<FavoritesGridSkeleton />}>
        <FavoritesGrid />
      </Suspense>
    </div>
  );
}
