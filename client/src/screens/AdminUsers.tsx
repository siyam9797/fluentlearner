import { useState } from "react";
import { Copy, Loader2, Plus, UserRound, X } from "lucide-react";
import { toast } from "sonner";
import AdminActionsMenu from "@/components/AdminActionsMenu";
import AdminPageHeader from "@/components/AdminPageHeader";
import AdminFilterDrawer, {
  AdminFilterButton,
  passesFilter,
  type FilterGroup,
  type FilterSelection,
} from "@/components/AdminFilterDrawer";
import { type AdminListView } from "@/components/AdminViewToggle";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { lastActive } from "@/lib/lastActive";
import { Link, useLocation } from "@/lib/router";
import {
  APP_ROLES,
  canManageEnrollments,
  canManageUsers,
  ROLE_DEFINITIONS,
  type AppRole,
} from "@shared/roles";

const roleTone: Record<AppRole, string> = {
  super_admin: "info",
  admin: "warning",
  marketing: "info",
  sales: "info",
  staff: "",
  mentor: "info",
  student: "inactive",
};

/** Profile photo, or the first letter of the name when there is none (or it fails to load). */
function UserAvatar({
  name,
  email,
  avatarUrl,
  size = "h-10 w-10",
}: {
  name: string | null;
  email: string;
  avatarUrl: string | null;
  size?: string;
}) {
  const [failed, setFailed] = useState(false);
  const label = name || email;
  return avatarUrl && !failed ? (
    // Plain <img>: /uploads/avatars must not go through the Next image optimizer (see next.config.ts).
    <img
      src={avatarUrl}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
      className={`${size} shrink-0 rounded-full object-cover bg-[var(--admin-background)]`}
    />
  ) : (
    <span
      aria-hidden="true"
      className={`${size} grid shrink-0 place-items-center rounded-full bg-[var(--admin-background)] font-semibold text-[var(--admin-heading)]`}
    >
      {label.charAt(0).toUpperCase()}
    </span>
  );
}

function randomPassword() {
  const chars = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint32Array(10));
  return Array.from(bytes, byte => chars[byte % chars.length]).join("");
}

/** Users → Management (every account that isn't a student) and Users → Students. */
export default function AdminUsers({ students }: { students?: boolean }) {
  const { user: currentUser, loading: authLoading } = useAuth();
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();
  const basePath = students ? "/admin/students" : "/admin/users";
  // Staff manage the Students list; Management is for Admins.
  const mayManageUsers = students
    ? canManageEnrollments(currentUser?.role)
    : canManageUsers(currentUser?.role);
  const { data: accounts = [], isLoading } = trpc.users.list.useQuery(
    undefined,
    { enabled: mayManageUsers }
  );
  const allUsers = accounts.filter(
    account => (account.role === "student") === !!students
  );
  const [view, setView] = useState<AdminListView>("table");
  const [filterOpen, setFilterOpen] = useState(false);
  const [filters, setFilters] = useState<FilterSelection>({
    role: [],
    status: [],
  });
  const statusOf = (account: (typeof allUsers)[number]) =>
    account.isActive ? "active" : "disabled";
  const users = allUsers.filter(
    account =>
      passesFilter(filters, "role", account.role) &&
      passesFilter(filters, "status", statusOf(account))
  );
  const roleGroup: FilterGroup = {
    key: "role",
    title: "Role",
    options: APP_ROLES.filter(role => role !== "student").map(role => ({
      value: role,
      label: ROLE_DEFINITIONS[role].label,
      count: allUsers.filter(account => account.role === role).length,
    })),
  };
  const filterGroups: FilterGroup[] = [
    ...(students ? [] : [roleGroup]),
    {
      key: "status",
      title: "Status",
      options: [
        ["active", "Active"],
        ["disabled", "Disabled"],
      ].map(([value, label]) => ({
        value,
        label,
        count: allUsers.filter(account => statusOf(account) === value).length,
      })),
    },
  ];
  const [shared, setShared] = useState<{
    email: string;
    password: string;
  } | null>(null);
  const update = trpc.users.update.useMutation({
    onSuccess: () => utils.users.list.invalidate(),
    onError: error => toast.error(error.message),
  });
  const reset = trpc.users.resetPassword.useMutation({
    onError: error => toast.error(error.message),
  });

  const copyDetails = async (email: string, password: string) => {
    await navigator.clipboard.writeText(
      `FluentLearner account\nLogin: ${window.location.origin}${students ? "/student" : "/admin"}\nEmail: ${email}\nPassword: ${password}`
    );
    toast.success("Login details copied");
  };

  const resetPassword = async (id: number, email: string) => {
    if (!confirm(`Set a new password for ${email}?`)) return;
    const password = randomPassword();
    await reset.mutateAsync({ id, password });
    setShared({ email, password });
    toast.success("Password reset");
  };

  const roleLabel = (account: (typeof users)[number]) => {
    const role = account.role as AppRole;
    return (
      <span className={`admin-status-label ${roleTone[role]}`}>
        {ROLE_DEFINITIONS[role].label}
      </span>
    );
  };

  if (!authLoading && !mayManageUsers) {
    return (
      <div className="grid min-h-[70vh] place-items-center px-6 text-center">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[var(--admin-heading)]">
            User management access required
          </h1>
          <p className="mt-2 text-sm text-[var(--admin-body)]">
            Your account can't manage these users.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="admin-dual-view-page admin-standard-page mx-auto min-h-screen w-full max-w-[1100px] px-6 py-10 sm:px-10 lg:px-12 lg:py-12">
      <AdminPageHeader
        title={students ? "Students" : "Management"}
        action={
          <div className="flex items-center gap-2">
            <AdminFilterButton
              label={students ? "Filter students" : "Filter users"}
              selection={filters}
              onClick={() => setFilterOpen(true)}
            />
            <Link href={`${basePath}/new`} className="admin-primary-button">
              <Plus className="h-4 w-4" />{" "}
              {students ? "New student" : "New user"}
            </Link>
          </div>
        }
      />

      {filterOpen && (
        <AdminFilterDrawer
          title={students ? "Filter students" : "Filter users"}
          groups={filterGroups}
          selection={filters}
          onChange={setFilters}
          onClose={() => setFilterOpen(false)}
          resultCount={users.length}
          view={view}
          onViewChange={setView}
        />
      )}

      {shared && (
        <div className="rounded-[var(--radius-card)] mb-6 flex flex-col gap-3 bg-[color-mix(in_srgb,var(--admin-success)_12%,var(--admin-card))] p-5 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-semibold text-[var(--admin-heading)]">
              Account credentials are ready
            </p>
            <p className="mt-1 break-all text-[var(--admin-body)]">
              {shared.email} ·{" "}
              <strong className="font-mono">{shared.password}</strong>
            </p>
          </div>
          <button
            className="admin-button admin-button-secondary"
            onClick={() => copyDetails(shared.email, shared.password)}
          >
            <Copy className="h-4 w-4" /> Copy
          </button>
          <button
            className="admin-button admin-button-secondary"
            onClick={() => setShared(null)}
            aria-label="Dismiss credentials"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {isLoading ? (
        <div className="grid min-h-64 place-items-center">
          <Loader2 className="h-7 w-7 animate-spin text-[var(--admin-primary)]" />
        </div>
      ) : allUsers.length === 0 ? (
        <div className="py-16 text-center text-[var(--admin-body)]">
          <UserRound className="mx-auto mb-3 h-10 w-10" />
          {students ? "No students yet." : "No management accounts yet."}
        </div>
      ) : users.length === 0 ? (
        <div className="py-16 text-center text-[var(--admin-body)]">
          {students
            ? "No students match these filters."
            : "No users match these filters."}
        </div>
      ) : view === "table" ? (
        <div className="admin-list-table-wrap">
          <table className="admin-list-table min-w-[820px]">
            <thead>
              <tr>
                <th>User</th>
                {!students && <th>Role</th>}
                <th>Last active</th>
                <th>Created</th>
                <th>Status</th>
                <th>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {users.map(account => (
                <tr key={account.id}>
                  <td>
                    <div className="flex items-center gap-3">
                      <UserAvatar
                        name={account.name}
                        email={account.email}
                        avatarUrl={account.avatarUrl}
                      />
                      <div className="min-w-0">
                        <p className="font-semibold text-[var(--admin-heading)]">
                          {account.name || "Unnamed user"}
                        </p>
                        <p className="mt-0.5 text-xs text-[var(--admin-body)]">
                          {account.email}
                        </p>
                      </div>
                    </div>
                  </td>
                  {!students && <td>{roleLabel(account)}</td>}
                  <td>
                    {account.lastSignedIn ? (
                      <span title={lastActive(account.lastSignedIn).full}>
                        {lastActive(account.lastSignedIn).label}
                      </span>
                    ) : (
                      "Never"
                    )}
                  </td>
                  <td>
                    {new Date(account.createdAt).toLocaleDateString("en-GB")}
                  </td>
                  <td>
                    <span
                      className={`admin-status-label ${account.isActive ? "" : "inactive"}`}
                    >
                      {account.isActive ? "Active" : "Disabled"}
                    </span>
                  </td>
                  <td>
                    <AdminActionsMenu
                      label={`Actions for ${account.name || account.email}`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          navigate(`${basePath}/${account.id}/edit`)
                        }
                      >
                        Edit user
                      </button>
                      <button
                        type="button"
                        disabled={account.id === currentUser?.id}
                        onClick={() =>
                          update.mutate({
                            id: account.id,
                            isActive: !account.isActive,
                          })
                        }
                      >
                        {account.isActive ? "Disable access" : "Enable access"}
                      </button>
                      <button
                        type="button"
                        disabled={reset.isPending}
                        onClick={() => resetPassword(account.id, account.email)}
                      >
                        Reset password
                      </button>
                    </AdminActionsMenu>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="admin-view-grid">
          {users.map(account => (
            <article
              key={account.id}
              className="admin-list-card flex flex-col p-5"
            >
              <div className="flex items-start gap-3">
                <UserAvatar
                  name={account.name}
                  email={account.email}
                  avatarUrl={account.avatarUrl}
                  size="h-11 w-11"
                />
                <div className="min-w-0 flex-1 pt-0.5">
                  <h3 className="line-clamp-2 break-words font-semibold leading-snug text-[var(--admin-heading)]">
                    {account.name || "Unnamed user"}
                  </h3>
                  <p
                    className="truncate text-xs text-[var(--admin-body)]"
                    title={account.email}
                  >
                    {account.email}
                  </p>
                </div>
                <AdminActionsMenu
                  label={`Actions for ${account.name || account.email}`}
                >
                  <button
                    type="button"
                    onClick={() => navigate(`${basePath}/${account.id}/edit`)}
                  >
                    Edit user
                  </button>
                  <button
                    type="button"
                    disabled={account.id === currentUser?.id}
                    onClick={() =>
                      update.mutate({
                        id: account.id,
                        isActive: !account.isActive,
                      })
                    }
                  >
                    {account.isActive ? "Disable access" : "Enable access"}
                  </button>
                  <button
                    type="button"
                    onClick={() => resetPassword(account.id, account.email)}
                  >
                    Reset password
                  </button>
                </AdminActionsMenu>
              </div>
              <div className="mt-auto flex items-center justify-between gap-3 pt-5">
                {roleLabel(account)}
                <span className="flex min-w-0 items-center gap-1.5 text-xs text-[var(--admin-body)]">
                  <span
                    aria-hidden
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                      account.isActive
                        ? "bg-[var(--admin-success)]"
                        : "bg-[var(--admin-body)] opacity-50"
                    }`}
                  />
                  <span className="truncate">
                    {account.isActive ? "Active" : "Disabled"} ·{" "}
                    {account.lastSignedIn
                      ? lastActive(account.lastSignedIn).label
                      : "Never signed in"}
                  </span>
                </span>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
