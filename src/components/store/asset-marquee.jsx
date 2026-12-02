import { Reveal } from "@/components/reveal";

/**
 * Animated asset showcase — two marquee rows moving in opposite directions,
 * inspired by the visual galleries on subscription asset sites. Purely
 * decorative: items are plain <div>s (no links, aria-hidden), so nothing in
 * the marquee is clickable or focusable.
 *
 * Pure CSS animation (translateX on a duplicated track) so it is seamless,
 * runs on the compositor, needs no scroll listeners, and cannot cause
 * horizontal overflow (the outer wrapper is overflow-hidden).
 * prefers-reduced-motion freezes both rows (see .marquee in globals.css).
 */
function MarqueeRow({ items, reverse = false, duration = 55 }) {
  if (!items.length) return null;
  // Duplicate the list so the -50% translate loops seamlessly.
  const track = [...items, ...items];
  return (
    <div className="marquee overflow-hidden" aria-hidden={false}>
      <div
        className="marquee-track"
        style={{
          animationDirection: reverse ? "reverse" : "normal",
          animationDuration: `${duration}s`,
        }}
      >
        {track.map((item, i) => (
          <div
            key={`${item.slug}-${i}`}
            aria-hidden="true"
            className="marquee-item group relative block w-56 shrink-0 overflow-hidden rounded-lg border border-line bg-surface sm:w-64 lg:w-72"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={item.thumb}
              alt=""
              loading="lazy"
              className="aspect-[4/3] size-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
            />
            <span className="pointer-events-none absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-background-deep/90 to-transparent px-3 pb-2 pt-6 text-xs font-medium text-primary opacity-0 transition-opacity duration-200 group-hover:opacity-100">
              {item.name}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AssetMarquee({ rowA, rowB }) {
  return (
    <Reveal as="section" className="relative space-y-4 overflow-hidden py-2" aria-label="Asset showcase">
      {/* Edge fade is done with a mask on each .marquee row (globals.css),
          so no overlay divs are needed here. */}
      <MarqueeRow items={rowA} duration={60} />
      <MarqueeRow items={rowB} reverse duration={75} />
    </Reveal>
  );
}
