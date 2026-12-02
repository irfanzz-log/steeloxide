import Link from "next/link";
import {
  Box,
  Car,
  Castle,
  Cat,
  Cuboid,
  Ghost,
  Layers,
  Mountain,
  Palette,
  PersonStanding,
  Rocket,
  Sofa,
  Sparkles,
  Sprout,
  Sword,
  Wand2,
} from "lucide-react";
import { Reveal } from "@/components/reveal";
import { T } from "@/components/t";

/**
 * Category icon map — slug → Lucide icon. Unknown slugs fall back to Layers.
 * Icons are picked here (server component) so each category card gets its
 * own relevant glyph instead of one generic icon.
 */
const CATEGORY_ICONS = {
  vehicle: Car,
  vehicles: Car,
  car: Car,
  character: PersonStanding,
  characters: PersonStanding,
  creature: Cat,
  creatures: Cat,
  monster: Ghost,
  weapon: Sword,
  weapons: Sword,
  environment: Mountain,
  environments: Mountain,
  nature: Sprout,
  prop: Sofa,
  props: Sofa,
  furniture: Sofa,
  architecture: Castle,
  building: Castle,
  interior: Cuboid,
  space: Rocket,
  "sci-fi": Rocket,
  scifi: Rocket,
  magic: Wand2,
  fantasy: Sparkles,
  art: Palette,
};

function iconFor(slug = "") {
  const key = slug.toLowerCase();
  return CATEGORY_ICONS[key] ?? Layers;
}

/**
 * "Explore the World of 3D Assets" — category cards with a per-category icon,
 * asset count, and a link to the category page. Data comes from the server
 * (categoryFacets); only real categories are rendered.
 */
export function ExploreCategories({ categories }) {
  if (!categories.length) return null;
  const visible = categories.filter((c) => (c._count?.links ?? 0) > 0).slice(0, 8);
  if (!visible.length) return null;

  return (
    <section className="mx-auto w-full px-4 py-14 sm:px-6 sm:py-20 lg:px-10">
      <Reveal>
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-2xl font-semibold tracking-tight text-primary sm:text-3xl">
            <T k="home.exploreTitle" />
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-secondary sm:text-base">
            <T k="home.exploreSub" />
          </p>
        </div>
      </Reveal>
      <div className="mt-10 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {visible.map((cat, i) => {
          const Icon = iconFor(cat.slug);
          const count = cat._count?.links ?? 0;
          return (
            <Reveal key={cat.id} delay={(i % 8) * 30}>
              <Link
                href={`/categories/${cat.slug}`}
                className="group flex h-full flex-col justify-between gap-6 rounded-lg border border-line bg-surface/70 p-5 transition-colors hover:border-accent/40 hover:bg-elevated focus-ring"
              >
                <div className="flex items-center justify-between">
                  <span className="grid size-9 place-items-center rounded-md border border-line bg-elevated text-secondary transition-colors group-hover:border-accent/40 group-hover:text-accent">
                    <Icon className="size-4" strokeWidth={1.7} />
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-muted">
                    <T k="category.nAssets" vars={{ n: count }} />
                  </span>
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-primary group-hover:text-accent">
                    {cat.name}
                  </h3>
                  {cat.description ? (
                    <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-muted">
                      {cat.description}
                    </p>
                  ) : null}
                </div>
              </Link>
            </Reveal>
          );
        })}
      </div>
    </section>
  );
}

/** "Why Choose Steeloxide" — four value props, data from i18n. */
const WHY_ITEMS = [
  { icon: Box, title: "home.why1Title", body: "home.why1Body" },
  { icon: Layers, title: "home.why2Title", body: "home.why2Body" },
  { icon: Sparkles, title: "home.why3Title", body: "home.why3Body" },
  { icon: Wand2, title: "home.why4Title", body: "home.why4Body" },
];

export function WhySteeloxide() {
  return (
    <section className="border-y border-line bg-surface/40">
      <div className="mx-auto w-full px-4 py-14 sm:px-6 sm:py-20 lg:px-10">
        <Reveal>
          <div className="max-w-2xl">
            <h2 className="text-2xl font-semibold tracking-tight text-primary sm:text-3xl">
              <T k="home.whyTitle" />
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-secondary sm:text-base">
              <T k="home.whySub" />
            </p>
          </div>
        </Reveal>
        <div className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {WHY_ITEMS.map((item, i) => (
            <Reveal key={item.title} delay={(i % 4) * 40}>
              <div className="h-full rounded-lg border border-line bg-surface/70 p-5">
                <span className="grid size-9 place-items-center rounded-md border border-line bg-elevated text-accent">
                  <item.icon className="size-4" strokeWidth={1.7} />
                </span>
                <h3 className="mt-4 text-sm font-semibold text-primary">
                  <T k={item.title} />
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-muted">
                  <T k={item.body} />
                </p>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
