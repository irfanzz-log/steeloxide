import {
  Activity,
  Boxes,
  Download,
  FolderTree,
  Gauge,
  Heart,
  KeyRound,
  LayoutDashboard,
  Receipt,
  Settings,
  ShieldAlert,
  ShoppingBag,
  Tags,
  Users,
} from "lucide-react";

/**
 * Icon registry for navigation.
 *
 * Nav arrays (nav-config.js, account-nav.js) store icons as STRING keys, not as
 * component references. A React component is a function, and functions cannot
 * cross the server→client boundary — passing one as a prop to a Client
 * Component throws "Functions cannot be passed directly to Client Components".
 *
 * Layouts here are Server Components, so any icon handed to <DashboardNav>
 * (a Client Component) has to be serializable. Look it up on the other side:
 *   const Icon = NAV_ICONS[item.icon];
 *
 * Keep this module free of "use client" so both server and client components
 * can import it.
 */
export const NAV_ICONS = {
  Activity,
  Boxes,
  Download,
  FolderTree,
  Gauge,
  Heart,
  KeyRound,
  LayoutDashboard,
  Receipt,
  Settings,
  ShieldAlert,
  ShoppingBag,
  Tags,
  Users,
};

/** Fallback so a typo degrades to a visible dot instead of crashing render. */
export function navIcon(key) {
  return NAV_ICONS[key] ?? Activity;
}
