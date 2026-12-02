import { ArrowRight, Receipt, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { loadAccountOverview } from "@/modules/account/account.service";
import { getStorage } from "@/modules/storage/storage.factory";
import { Card, CardBody, CardHeader, EmptyState } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { Price } from "@/components/price";
import { formatDate } from "@/lib/format";
import { T } from "@/components/t";

/**
 * Account overview — three sections only:
 *   A. Orders stat card (clickable → /account/transactions)
 *   B. Recent transactions (latest 5, full width)
 *   C. Profile & Security card (clickable → /account/settings)
 * No favorites card, no technical metadata (session, role, tokens).
 */
export async function AccountOverview() {
  const overview = await loadAccountOverview({ recentOrders: 5 });

  if (!overview) {
    return (
      <p className="rounded border px-4 py-3 text-sm banner-error">
        <T k="member.sessionEndedLine" />{" "}
        <Link href="/login?next=/account" className="underline">
          <T k="auth.signIn" />
        </Link>
        .
      </p>
    );
  }

  const { user, stats, recentOrders } = overview;
  const storage = getStorage();
  const displayName = user.name?.trim() || user.email.split("@")[0];

  return (
    <div className="space-y-6">
      {/* Account header — greeting + name/email only */}
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-primary sm:text-2xl">
          <T k="account.welcome" vars={{ name: displayName }} />
        </h1>
        <p className="mt-1 text-sm text-muted">
          {user.name ? `${user.name} · ` : ""}
          <span className="break-all">{user.email}</span>
        </p>
      </div>

      {/* A + C — two cards in one row on desktop, stacked on mobile */}
      <div className="grid gap-4 sm:grid-cols-2">
        <Link
          href="/account/transactions"
          className="group rounded-lg border border-line bg-surface p-4 transition-colors hover:border-line-strong hover:bg-elevated focus-ring"
        >
          <div className="flex items-center justify-between gap-2">
            <Receipt className="size-4 text-muted group-hover:text-accent" strokeWidth={1.7} />
            <span className="text-2xl font-semibold tabular-nums text-primary">{stats.orders}</span>
          </div>
          <p className="mt-3 text-sm font-medium text-primary"><T k="account.orders" /></p>
          <p className="mt-0.5 text-xs text-muted"><T k="account.ordersStatSub" /></p>
        </Link>

        <Link
          href="/account/settings"
          className="group rounded-lg border border-line bg-surface p-4 transition-colors hover:border-line-strong hover:bg-elevated focus-ring"
        >
          <div className="flex items-center justify-between gap-2">
            <ShieldCheck className="size-4 text-muted group-hover:text-accent" strokeWidth={1.7} />
            <ArrowRight className="size-4 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-accent" />
          </div>
          <p className="mt-3 text-sm font-medium text-primary"><T k="account.profileSecurity" /></p>
          <p className="mt-0.5 text-xs text-muted"><T k="account.profileSecuritySub" /></p>
        </Link>
      </div>

      {/* B — Recent transactions, full width */}
      <Card>
        <CardHeader
          title={<T k="account.recentTransactions" />}
          description={<T k="account.recentSub" />}
          actions={
            <Link
              href="/account/transactions"
              className="inline-flex items-center gap-1 text-xs text-muted transition-colors hover:text-primary"
            >
              <T k="account.viewAll" /> <ArrowRight className="size-3" />
            </Link>
          }
        />
        {recentOrders.length ? (
          <ul className="divide-y divide-line/70">
            {recentOrders.map((order) => {
              const item = order.items[0];
              const asset = item?.asset;
              const cover = asset?.images?.[0];
              const thumb = cover ? storage.publicUrl({ key: cover.objectKey }) : null;
              return (
                <li key={order.id}>
                  <Link
                    href={`/account/transactions?order=${order.id}`}
                    className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-elevated/50"
                  >
                    {thumb ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={thumb}
                        alt=""
                        className="size-10 shrink-0 rounded border border-line object-cover"
                      />
                    ) : (
                      <span className="size-10 shrink-0 rounded border border-line bg-elevated" aria-hidden />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-primary">
                        {asset?.name ?? <T k="account.transactions" />}
                      </span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-muted">
                        <span className="font-mono">{order.reference}</span>
                        <span aria-hidden>·</span>
                        <span className="tabular-nums">{formatDate(order.createdAt)}</span>
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      <StatusBadge status={order.status} size="xs" />
                      <span className="text-xs font-medium tabular-nums text-secondary">
                        <Price amount={order.total} currency={order.currency} />
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <CardBody>
            <EmptyState
              icon={Receipt}
              title={<T k="account.noTransactions" />}
              description={<T k="account.noTransactionsHint" />}
              action={
                <Link
                  href="/assets"
                  className="inline-flex items-center gap-1 text-xs text-accent hover:text-accent-hover"
                >
                  <T k="member.browseCatalog" /> <ArrowRight className="size-3" />
                </Link>
              }
            />
          </CardBody>
        )}
      </Card>
    </div>
  );
}
