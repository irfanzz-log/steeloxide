import { Heart } from "lucide-react";
import Link from "next/link";
import { AssetCard, AssetCardSkeleton } from "@/components/asset-card";
import { Reveal } from "@/components/reveal";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/card";
import { requireAccountUser } from "@/modules/account/account.service";
import { listFavorites } from "@/modules/assets/asset.repository";
import { attachAssetMedia } from "@/modules/assets/asset.urls";
import { T } from "@/components/t";

export async function FavoritesGrid() {
  const user = await requireAccountUser();
  const assets = await listFavorites(user.id);

  if (!assets.length) {
    return (
      <EmptyState
        icon={Heart}
        title={<T k="favorites.empty" />}
        description={<T k="favorites.emptyHint" />}
        action={
          <Button asChild variant="secondary" size="sm">
            <Link href="/assets"><T k="member.browseCatalog" /></Link>
          </Button>
        }
      />
    );
  }

  // Resolve public thumbnail + preview GLB URLs server-side so storage keys never reach the client.
  const withUrls = attachAssetMedia(assets);

  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
      {withUrls.map((asset, i) => (
        <Reveal key={asset.id} delay={(i % 8) * 30}>
          <AssetCard asset={asset} isFavorite />
        </Reveal>
      ))}
    </div>
  );
}

export function FavoritesGridSkeleton({ count = 4 }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
      {Array.from({ length: count }, (_, i) => (
        <AssetCardSkeleton key={i} />
      ))}
    </div>
  );
}
