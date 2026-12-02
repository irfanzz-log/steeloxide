import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight } from "lucide-react";
import { AssetCard, AssetCardSkeleton } from "@/components/asset-card";
import { Reveal } from "@/components/reveal";
import { Button } from "@/components/ui/button";
import { SectionHeading } from "@/components/ui/card";
import { getSessionUser } from "@/lib/auth";
import { T } from "@/components/t";
import {
  favoriteIdsFor,
  listHeroShowcaseAssets,
  listPopularAssets,
  listPublicAssets,
  categoryFacets,
} from "@/modules/assets/asset.repository";
import { attachAssetMedia } from "@/modules/assets/asset.urls";
import { HeroSlider } from "@/components/hero-slider";
import { AssetMarquee } from "@/components/store/asset-marquee";
import { ExploreCategories, WhySteeloxide } from "@/components/store/home-sections";
import { FaqAccordion } from "@/components/store/faq-accordion";

export const metadata = { title: "Premium 3D Assets" };

function AssetGrid({ assets, favorites }) {
  return (
    <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:gap-x-4 md:grid-cols-3 lg:grid-cols-4 lg:grid-cols-5">
      {assets.map((asset, i) => (
        <Reveal key={asset.id} delay={(i % 8) * 30}>
          <AssetCard asset={asset} isFavorite={favorites.has(asset.id)} />
        </Reveal>
      ))}
    </div>
  );
}

function GridSkeleton({ count = 4 }) {
  return (
    <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:gap-x-4 md:grid-cols-3 lg:grid-cols-4 lg:grid-cols-5">
      {Array.from({ length: count }, (_, i) => (
        <AssetCardSkeleton key={i} />
      ))}
    </div>
  );
}

function BlockSkeleton({ rows = 3 }) {
  return (
    <div className="space-y-4">
      <div className="skeleton h-6 w-40 rounded" />
      <div className="skeleton h-4 w-64 rounded" />
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skeleton h-24 w-full rounded" />
      ))}
    </div>
  );
}

/** Attach public URLs + preview GLB (server-side, no storage keys leak). */
function withUrls(list) {
  return attachAssetMedia(list);
}

async function favoriteSet(user, lists) {
  const allIds = [...new Set(lists.flat().map((a) => a.id))];
  return favoriteIdsFor(user?.id, allIds);
}

/**
 * Animated showcase — two marquee rows from real published assets with
 * cover images. Row A uses the newest batch, row B a popular batch, so the
 * two rows show different assets. Each item links to its detail page.
 */
async function ShowcaseMarquee() {
  const [newest, popular] = await Promise.all([
    listPublicAssets({ perPage: 8, sort: "newest" }),
    listPublicAssets({ perPage: 8, sort: "popular" }),
  ]);
  const withMedia = withUrls([...newest.items, ...popular.items]);
  const rowA = withMedia
    .slice(0, 8)
    .filter((a) => a.coverUrl)
    .map((a) => ({ slug: a.slug, name: a.name, thumb: a.coverUrl }));
  const rowB = withMedia
    .slice(8)
    .filter((a) => a.coverUrl)
    .map((a) => ({ slug: a.slug, name: a.name, thumb: a.coverUrl }));
  if (!rowA.length && !rowB.length) return null;
  return <AssetMarquee rowA={rowA} rowB={rowB} />;
}

function MarqueeSkeleton() {
  return (
    <div className="space-y-4 py-2" aria-hidden>
      <div className="skeleton h-40 w-full rounded-lg sm:h-44 lg:h-48" />
      <div className="skeleton h-40 w-full rounded-lg sm:h-44 lg:h-48" />
    </div>
  );
}

/** Most Saved — popular assets from the DB, existing card component. */
async function MostSavedSection() {
  const user = await getSessionUser();
  const popular = await listPopularAssets(8);
  if (popular.length === 0) return null;
  const favorites = await favoriteSet(user, [popular]);
  const assets = withUrls(popular);

  return (
    <div className="mx-auto w-full px-4 py-14 sm:px-6 sm:py-20 lg:px-10">
      <Reveal as="section" className="space-y-5">
        <SectionHeading
          title={<T k="home.popular" />}
          description={<T k="home.popularSub" />}
          actions={
            <Link href="/assets?sort=popular" className="text-sm text-secondary hover:text-primary">
              <T k="home.viewAll" /> →
            </Link>
          }
        />
        <AssetGrid assets={assets} favorites={favorites} />
      </Reveal>
    </div>
  );
}

/** Explore categories — real DB categories with per-category icons. */
async function ExploreSection() {
  const categories = await categoryFacets();
  return <ExploreCategories categories={categories} />;
}

const FAQ_ITEMS = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({
  q: `home.faq${n}q`,
  a: `home.faq${n}a`,
}));

function FaqSection() {
  return (
    <section className="mx-auto w-full px-4 py-14 sm:px-6 sm:py-20 lg:px-10">
      <Reveal>
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-2xl font-semibold tracking-tight text-primary sm:text-3xl">
            <T k="home.faqTitle" />
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-secondary sm:text-base">
            <T k="home.faqSub" />
          </p>
        </div>
      </Reveal>
      <Reveal delay={100} className="mx-auto mt-10 max-w-3xl">
        <FaqAccordion items={FAQ_ITEMS} />
      </Reveal>
    </section>
  );
}

/** Hero stats need catalog counts — isolated so the hero copy stays static. */
async function HeroStats() {
  const categories = await categoryFacets();
  const { total } = await listPublicAssets({ perPage: 1, sort: "newest" });

  return (
    <dl className="mt-10 grid max-w-md grid-cols-2 gap-6 border-t border-line pt-6">
      <div>
        <dt className="text-xs uppercase tracking-wider text-muted"><T k="hero.statAssets" /></dt>
        <dd className="mt-1 font-mono text-lg text-primary">{total > 0 ? `${total}+` : "—"}</dd>
      </div>
      <div>
        <dt className="text-xs uppercase tracking-wider text-muted"><T k="hero.statCategories" /></dt>
        <dd className="mt-1 font-mono text-lg text-primary">{categories.length}</dd>
      </div>
    </dl>
  );
}

function HeroStatsSkeleton() {
  return (
    <dl className="mt-10 grid max-w-md grid-cols-2 gap-6 border-t border-line pt-6">
      {["hero.statAssets", "hero.statCategories"].map((key) => (
        <div key={key}>
          <dt className="text-xs uppercase tracking-wider text-muted"><T k={key} /></dt>
          <dd className="mt-1">
            <div className="skeleton h-6 w-14 rounded" />
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Hero background slides — primary gallery image of each featured asset. */
async function HeroSlides() {
  const rows = await listHeroShowcaseAssets(7);
  const withMedia = attachAssetMedia(rows);
  const slides = withMedia.map((a) => a.coverUrl).filter(Boolean);
  if (slides.length === 0) return null;
  return <HeroSlider slides={slides} />;
}

export default function HomePage() {
  return (
    <main>
      {/* Hero — dark steel surface with faint blueprint grid, static shell.
          The asset slideshow sits as an absolute background layer on the
          right; all copy, buttons and stats below are untouched. */}
      <section className="steel-surface relative overflow-hidden border-b border-line">
        <div className="hero-grid absolute inset-0" aria-hidden />
        <Suspense fallback={null}>
          <HeroSlides />
        </Suspense>
        <div className="relative mx-auto w-full px-4 py-16 sm:px-6 sm:py-24 lg:px-10 lg:py-28">
          <div className="max-w-2xl">
            <Reveal as="h1" variant="left" className="text-3xl font-semibold leading-[1.12] tracking-tight text-primary sm:text-5xl">
              <T k="hero.title1" />
              <br />
              <span className="text-secondary"><T k="hero.title2" /></span>
            </Reveal>
            <Reveal as="p" delay={120} className="mt-5 max-w-xl text-sm leading-relaxed text-secondary sm:text-base">
              <T k="hero.subtitle" />
            </Reveal>
            <Reveal as="div" delay={220} className="mt-7 flex flex-wrap items-center gap-3">
              <Button asChild size="lg">
                <Link href="/assets">
                  <T k="hero.ctaBrowse" /> <ArrowRight className="size-4" />
                </Link>
              </Button>
              <Button asChild variant="outline" size="lg">
                <Link href="/categories"><T k="hero.ctaCategories" /></Link>
              </Button>
            </Reveal>
            <Reveal delay={320}>
              <Suspense fallback={<HeroStatsSkeleton />}>
                <HeroStats />
              </Suspense>
            </Reveal>
          </div>
        </div>
      </section>

      {/* Animated asset showcase — two marquee rows, opposite directions */}
      <div className="py-10 sm:py-14">
        <Suspense fallback={<MarqueeSkeleton />}>
          <ShowcaseMarquee />
        </Suspense>
      </div>

      {/* Explore 3D assets — real categories with per-category icons */}
      <Suspense fallback={null}>
        <ExploreSection />
      </Suspense>

      {/* Why choose Steeloxide */}
      <WhySteeloxide />

      {/* Most saved — popular assets from the database */}
      <Suspense fallback={<div className="mx-auto w-full px-4 py-14 sm:px-6 lg:px-10"><BlockSkeleton rows={2} /></div>}>
        <MostSavedSection />
      </Suspense>

      {/* CTA — elevated card on the dark canvas, white pill button */}
      <section className="mx-auto w-full px-4 pb-16 pt-4 sm:px-6 lg:px-10">
        <Reveal>
          <div className="rounded-xl bg-elevated px-6 py-12 text-center sm:px-12 sm:py-16">
            <h2 className="mx-auto max-w-xl text-2xl font-semibold tracking-tight text-primary sm:text-3xl">
              <T k="home.ctaTitle" />
            </h2>
            <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-secondary">
              <T k="home.ctaSub" />
            </p>
            <div className="mt-6">
              <Button asChild size="lg">
                <Link href="/assets">
                  <T k="home.ctaBtn" /> <ArrowRight className="size-4" />
                </Link>
              </Button>
            </div>
          </div>
        </Reveal>
      </section>

      {/* FAQ */}
      <FaqSection />
    </main>
  );
}
