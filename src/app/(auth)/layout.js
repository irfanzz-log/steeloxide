import Link from "next/link";
import { Logo } from "@/components/brand";
import { T } from "@/components/t";
import { TAttrs } from "@/components/t-attrs";

// Fixed so /login and /register stay fully prerenderable under Cache Components
// (a bare `new Date()` here fails the build with blocking-prerender-current-time).
// Bump when the copyright year should advance — same convention as site-footer.
const COPYRIGHT_YEAR = 2026;

export default function AuthLayout({ children }) {
  return (
    <main className="steel-surface flex min-h-dvh flex-col items-center justify-center px-4 py-12">
      <TAttrs keys={{ "aria-label": "shell.homeAria" }}>
        <Link href="/" className="mb-8 inline-flex" aria-label="Steel Oxide home">
          <Logo size="md" />
        </Link>
      </TAttrs>

      <div className="w-full max-w-sm rounded-lg border border-line bg-surface p-6 shadow-[0_24px_60px_-24px_rgba(0,0,0,0.8)]">
        {children}
      </div>

      <p className="mt-6 text-center text-xs text-muted">
        <T k="shell.authCopyright" vars={{ year: COPYRIGHT_YEAR }} />
      </p>
    </main>
  );
}
