/**
 * Nav definitions only — deliberately free of "use client" and hooks so server
 * components can import the arrays.
 *
 * IMPORTANT: `icon` is a STRING key into NAV_ICONS (src/components/nav-icons.js),
 * never the component itself. These arrays are passed from Server Components
 * (the admin/superadmin layouts) into <DashboardNav>, which is a Client
 * Component — functions cannot cross that boundary and would throw
 * "Functions cannot be passed directly to Client Components".
 *
 * Same rule for copy: `labelKey` is a plain dictionary key string, translated
 * in the consuming client component. `label` stays as the untranslated
 * fallback so nothing breaks if a key is missing.
 */
export const ADMIN_NAV = [
  { href: "/admin", label: "Ringkasan", labelKey: "nav.admin.overview", icon: "LayoutDashboard", exact: true },
  { href: "/admin/assets", label: "Aset", labelKey: "nav.admin.assets", icon: "Boxes" },

  { href: "/admin/categories", label: "Kategori", labelKey: "nav.admin.categories", icon: "FolderTree" },
  { href: "/admin/tags", label: "Tag", labelKey: "nav.admin.tags", icon: "Tags" },
  { href: "/admin/orders", label: "Pesanan", labelKey: "nav.admin.orders", icon: "ShoppingBag" },
];

export const SUPERADMIN_NAV = [
  { href: "/superadmin", label: "Ringkasan", labelKey: "nav.super.overview", icon: "ShieldAlert", exact: true },
  { href: "/superadmin/users", label: "Pengguna", labelKey: "nav.super.users", icon: "Users" },
  { href: "/superadmin/roles", label: "Peran", labelKey: "nav.super.roles", icon: "KeyRound" },
  { href: "/superadmin/audit-logs", label: "Log audit", labelKey: "nav.super.audit", icon: "Activity" },
  { href: "/superadmin/settings", label: "Pengaturan", labelKey: "nav.super.settings", icon: "Settings" },
];
