import Link from "next/link";
import { Logo } from "./brand";
import { T } from "./t";

// Fixed so the shell stays fully prerenderable under Cache Components.
// Bump this when you want the copyright year to advance.
const COPYRIGHT_YEAR = 2026;

const COLUMNS = [
  {
    titleKey: "footer.shop",
    links: [
      { href: "/assets", labelKey: "footer.allAssets" },
      { href: "/categories", labelKey: "nav.categories" },
      { href: "/assets?sort=newest", labelKey: "footer.recent" },
      { href: "/assets?sort=popular", labelKey: "footer.popular" },
    ],
  },
  {
    titleKey: "footer.account",
    links: [
      { href: "/account", labelKey: "footer.myAccount" },
      { href: "/account/favorites", labelKey: "account.favorites" },
      { href: "/account/orders", labelKey: "account.orders" },
      { href: "/account/downloads", labelKey: "account.downloads" },
    ],
  },
  {
    titleKey: "footer.help",
    links: [
      { href: "/search", labelKey: "search.title" },
      { href: "/login", labelKey: "auth.signIn" },
      { href: "/register", labelKey: "auth.signUp" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="mt-12 border-t border-line">
      <div className="mx-auto grid w-full gap-10 px-4 py-12 sm:px-6 lg:px-10 md:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div className="space-y-3">
          <Logo />
          <p className="max-w-xs text-sm leading-relaxed text-muted">
            <T k="footer.tagline" />
          </p>
        </div>
        {COLUMNS.map((col) => (
          <div key={col.titleKey}>
            <p className="mb-3 text-xs font-medium uppercase tracking-wider text-secondary">
              <T k={col.titleKey} />
            </p>
            <ul className="space-y-2">
              {col.links.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="text-sm text-muted hover:text-primary">
                    <T k={link.labelKey} />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-line">
        <div className="mx-auto flex w-full flex-col gap-2 px-4 py-5 text-xs lg:px-10 text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>© {COPYRIGHT_YEAR} Steel Oxide.</p>
          <p className="font-mono text-[11px] tracking-tight">
            <T k="footer.tagline" />
          </p>
        </div>
      </div>
    </footer>
  );
}
