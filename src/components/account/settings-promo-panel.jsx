import Link from "next/link";
import { ArrowRight, Box } from "lucide-react";
import { Button } from "@/components/ui/button";
import { T } from "@/components/t";
import { listFeaturedAssets } from "@/modules/assets/asset.repository";
import { attachAssetMedia } from "@/modules/assets/asset.urls";

/**
 * Promotional side panel for /account/settings (desktop right column).
 *
 * Shows up to 3 featured 3D assets from the real catalog — actual project
 * visuals, not stock. Falls back to a subtle placeholder tile when the
 * catalog has no featured assets yet, so the panel never renders empty.
 *
 * Note: no brand mark (box icon / brand name) here — Account Settings stays
 * branding-free per the final UI polish spec.
 */
export async function SettingsPromoPanel() {
  const featured = await listFeaturedAssets(3);
  const assets = attachAssetMedia(featured);

  return (
    <aside
      aria-label="Featured assets"
      className="relative overflow-hidden rounded-lg border border-line bg-surface lg:sticky lg:top-20"
    >
      {/* Subtle grid backdrop, same texture as the public hero */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_bottom,rgba(154,179,245,0.06)_1px,transparent_1px)] [background-size:56px_56px] [mask-image:radial-gradient(ellipse_at_50%_0%,black,transparent_75%)]"
      />
      <div className="relative space-y-5 p-6">
        <div className="space-y-2">
          <h2 className="text-xl font-semibold leading-snug tracking-tight text-primary">
            <T k="promo.headline" />
          </h2>
          <p className="text-sm leading-relaxed text-secondary">
            <T k="promo.description" />
          </p>
        </div>

        {assets.length ? (
          <ul className="grid grid-cols-3 gap-2">
            {assets.map((asset) => (
              <li key={asset.id}>
                <Link
                  href={`/assets/${asset.slug}`}
                  title={asset.name}
                  className="group block overflow-hidden rounded-md border border-line bg-deep transition-colors hover:border-line-strong focus-ring"
                >
                  {asset.thumbnailUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={asset.thumbnailUrl}
                      alt={asset.name}
                      className="aspect-square w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                    />
                  ) : (
                    <span className="grid aspect-square w-full place-items-center text-muted">
                      <Box className="size-5" strokeWidth={1.5} />
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className="grid size-full place-items-center rounded-md border border-line bg-elevated/50 py-8 text-muted">
            <Box className="size-8" strokeWidth={1.2} aria-hidden />
          </div>
        )}

        <Button asChild size="md" className="w-full sm:w-auto">
          <Link href="/assets">
            <T k="promo.cta" /> <ArrowRight className="size-4" />
          </Link>
        </Button>
      </div>
    </aside>
  );
}
