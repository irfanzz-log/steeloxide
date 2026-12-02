import Link from "next/link";

import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { SUPERADMIN_NAV, ADMIN_NAV } from "@/components/nav-config";
import { ROLES } from "@/lib/rbac";
import { T } from "@/components/t";

export const metadata = { title: "Roles" };

/**
 * Role reference.
 *
 * Roles are a fixed three-tier ladder evaluated by src/lib/rbac.js (RANK map):
 * MEMBER < ADMIN < SUPERADMIN. There is deliberately no role editor: the only
 * legal transitions are MEMBER→ADMIN and ADMIN→MEMBER, performed per user on
 * /superadmin/users. SUPERADMIN is never assignable through any API — it is
 * seeded out-of-band (see README).
 */

const ROLE_LOWER_KEY = {
  MEMBER: "super.role.memberLower",
  ADMIN: "super.role.adminLower",
  SUPERADMIN: "super.role.superadminLower",
};

const MATRIX = [
  {
    capability: "super.cap.browse",
    MEMBER: true,
    ADMIN: true,
    SUPERADMIN: true,
  },
  { capability: "super.cap.preview", MEMBER: true, ADMIN: true, SUPERADMIN: true },
  { capability: "super.cap.favorites", MEMBER: true, ADMIN: true, SUPERADMIN: true },
  { capability: "super.cap.orders", MEMBER: true, ADMIN: true, SUPERADMIN: true },
  { capability: "super.cap.freeDownload", MEMBER: true, ADMIN: true, SUPERADMIN: true },
  { capability: "super.cap.paidDownload", MEMBER: true, ADMIN: true, SUPERADMIN: true },
  { capability: "super.cap.manageAssets", MEMBER: false, ADMIN: true, SUPERADMIN: true },
  { capability: "super.cap.uploads", MEMBER: false, ADMIN: true, SUPERADMIN: true },
  { capability: "super.cap.taxonomy", MEMBER: false, ADMIN: true, SUPERADMIN: true },
  { capability: "super.cap.allOrders", MEMBER: false, ADMIN: true, SUPERADMIN: true },
  { capability: "super.cap.users", MEMBER: false, ADMIN: false, SUPERADMIN: true },
  { capability: "super.cap.deactivate", MEMBER: false, ADMIN: false, SUPERADMIN: true },
  { capability: "super.cap.auditRead", MEMBER: false, ADMIN: false, SUPERADMIN: true },
  { capability: "super.cap.settings", MEMBER: false, ADMIN: false, SUPERADMIN: true },
];

const ROLE_NOTES = {
  MEMBER: ["super.note.member1", "super.note.member2"],
  ADMIN: ["super.note.admin1", "super.note.admin2", "super.note.admin3"],
  SUPERADMIN: [
    "super.note.superadmin1",
    "super.note.superadmin2",
    "super.note.superadmin3",
  ],
};

function Cell({ allowed }) {
  return allowed ? (
    <Badge tone="success">
      <T k="super.cellYes" />
    </Badge>
  ) : (
    <span className="text-xs text-muted">—</span>
  );
}

export default function SuperadminRolesPage() {
  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold tracking-tight text-primary">
          <T k="super.rolesTitle" />
        </h2>
        <p className="mt-1 text-sm text-secondary">
          <T k="super.rolesSubBefore" />
          <Link href="/superadmin/users" className="text-accent hover:underline">
            <T k="super.rolesUsersLink" />
          </Link>
          <T k="super.rolesSubAfter" />
        </p>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        {Object.values(ROLES).map((role) => (
          <Card key={role}>
            <CardHeader
              title={<T k={ROLE_LOWER_KEY[role]} />}
              description={
                role === "MEMBER" ? (
                  <T k="super.rank0" />
                ) : role === "ADMIN" ? (
                  <T k="super.rank1" />
                ) : (
                  <T k="super.rankTop" />
                )
              }
              actions={
                <Badge tone={role === "SUPERADMIN" ? "warning" : role === "ADMIN" ? "info" : "neutral"}>
                  {role}
                </Badge>
              }
            />
            <CardBody>
              <ul className="space-y-1.5">
                {ROLE_NOTES[role].map((note) => (
                  <li key={note} className="flex gap-2 text-xs text-secondary">
                    <span className="mt-1.5 size-1 shrink-0 rounded-full bg-line-strong" />
                    <T k={note} />
                  </li>
                ))}
              </ul>
            </CardBody>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader
          title={<T k="super.matrixTitle" />}
          description={<T k="super.matrixSub" />}
        />
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead className="bg-surface">
              <tr>
                <th className="border-b border-line px-4 py-2.5 text-left text-[11px] font-medium uppercase tracking-wider text-muted">
                  <T k="super.thCapability" />
                </th>
                {Object.values(ROLES).map((role) => (
                  <th
                    key={role}
                    className="border-b border-line px-4 py-2.5 text-center text-[11px] font-medium uppercase tracking-wider text-muted"
                  >
                    <T k={ROLE_LOWER_KEY[role]} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {MATRIX.map((row) => (
                <tr key={row.capability} className="border-b border-line/70 last:border-0">
                  <td className="px-4 py-2.5 text-secondary">
                    <T k={row.capability} />
                  </td>
                  {Object.values(ROLES).map((role) => (
                    <td key={role} className="px-4 py-2.5 text-center">
                      <Cell allowed={row[role]} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <CardHeader
          title={<T k="super.surfacesTitle" />}
          description={<T k="super.surfacesSub" />}
        />
        <CardBody className="grid gap-4 md:grid-cols-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-muted">
              <T k="super.role.member" />
            </p>
            <p className="mt-1 font-mono text-[11px] text-secondary">
              /account, /account/favorites, /account/orders, /account/downloads
            </p>
          </div>
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-muted">
              <T k="super.role.admin" />
            </p>
            <p className="mt-1 font-mono text-[11px] text-secondary">
              {ADMIN_NAV.map((n) => n.href).join(", ")}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-muted">
              <T k="super.role.superadmin" />
            </p>
            <p className="mt-1 font-mono text-[11px] text-secondary">
              {SUPERADMIN_NAV.map((n) => n.href).join(", ")}
            </p>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
