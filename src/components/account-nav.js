/**
 * Shared links for the member account area.
 *
 * The sidebar is intentionally minimal: the Overview page carries the
 * favorites/orders summaries and recent transactions, so only Overview and
 * Account Settings remain as navigation entries. The favorites / orders /
 * downloads pages still exist and stay reachable from the Overview cards,
 * the storefront footer and direct URLs.
 *
 * `icon` is a STRING key into NAV_ICONS (src/components/nav-icons.js), not a
 * component — this array is passed from the (account) Server layout into
 * <DashboardNav>, a Client Component. Same for `labelKey`: a plain dictionary
 * key translated by the consumer, with `label` kept as the fallback copy.
 */
export const ACCOUNT_NAV = [
  { href: "/account", label: "Ringkasan", labelKey: "nav.account.overview", icon: "LayoutDashboard", exact: true },
  { href: "/account/settings", label: "Pengaturan", labelKey: "nav.account.settings", icon: "Settings" },
];
