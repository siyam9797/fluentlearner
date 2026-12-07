import { useEffect, useState, type FormEvent } from "react";
import { Check, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import AdminPageHeader from "@/components/AdminPageHeader";
import { useAuth } from "@/_core/hooks/useAuth";
import { useLocation } from "@/lib/router";
import { trpc } from "@/lib/trpc";
import {
  APP_ROLES,
  canChangeEmailOf,
  canManageEnrollments,
  canManageUsers,
  ROLE_DEFINITIONS,
  type AppRole,
} from "@shared/roles";
import AdminSelect from "@/components/AdminSelect";

const field =
  "mt-2 h-11 w-full border border-[var(--admin-border)] bg-white px-3 text-sm outline-none focus:border-[var(--admin-primary)]";

export default function AdminUserEdit({ id }: { id: number }) {
  const { user, loading } = useAuth();
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();
  // Staff get student accounts only (the server sends them nothing else).
  const mayManage = canManageEnrollments(user?.role);
  const { data: users = [], isLoading } = trpc.users.list.useQuery(undefined, {
    enabled: mayManage,
  });
  const account = users.find(item => item.id === id);
  // Back to the list the account is on: Students or Management.
  const list =
    account?.role === "student"
      ? { label: "Students", href: "/admin/students" }
      : { label: "Management", href: "/admin/users" };
  const [form, setForm] = useState<{
    name: string;
    email: string;
    role: AppRole;
    isActive: boolean;
  }>({ name: "", email: "", role: "student", isActive: true });

  useEffect(() => {
    if (!account) return;
    setForm({
      name: account.name || "",
      email: account.email,
      role: account.role as AppRole,
      isActive: account.isActive,
    });
  }, [account]);

  const update = trpc.users.update.useMutation({
    onSuccess: async () => {
      await utils.users.list.invalidate();
      toast.success("User updated");
      navigate(form.role === "student" ? "/admin/students" : "/admin/users");
    },
    onError: error => toast.error(error.message),
  });

  const remove = trpc.users.delete.useMutation({
    onSuccess: async () => {
      await utils.users.list.invalidate();
      toast.success("User deleted");
      navigate(list.href);
    },
    onError: error => toast.error(error.message),
  });

  const assignableRoles = APP_ROLES.filter(
    role =>
      user?.role === "super_admin" ||
      (role !== "super_admin" && role !== "admin")
  );
  // The local developer login (id 0) is linked to the account with its email.
  const isSelf =
    !!account &&
    (account.id === user?.id ||
      account.email.toLowerCase() === user?.email?.toLowerCase());
  const roleLocked =
    isSelf ||
    !canManageUsers(user?.role) ||
    (user?.role !== "super_admin" &&
      (account?.role === "super_admin" || account?.role === "admin"));

  const emailEditable = !!account && canChangeEmailOf(user?.role, account.role);
  const emailChanged =
    !!account &&
    form.email.trim().toLowerCase() !== account.email.toLowerCase();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!account) return;
    if (
      emailChanged &&
      !confirm(
        `Change the sign-in email from ${account.email} to ${form.email.trim()}? They will sign in with the new email from now on.`
      )
    )
      return;
    update.mutate({
      id,
      name: form.name,
      email: emailEditable && emailChanged ? form.email.trim() : undefined,
      role: roleLocked ? undefined : form.role,
      isActive: isSelf ? undefined : form.isActive,
    });
  };

  if (!loading && !mayManage) {
    return (
      <div className="grid min-h-[70vh] place-items-center text-center">
        User management access required.
      </div>
    );
  }

  if (isLoading || !account) {
    return (
      <div className="grid min-h-[60vh] place-items-center">
        {isLoading ? (
          <Loader2 className="h-7 w-7 animate-spin text-[var(--admin-primary)]" />
        ) : (
          <span className="text-sm text-[var(--admin-body)]">
            User not found.
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="admin-standard-page mx-auto min-h-screen w-full max-w-[1100px] px-6 py-10 sm:px-10 lg:px-12 lg:py-12">
      <AdminPageHeader title="Edit user" parent={list} />
      <form onSubmit={submit} className="max-w-3xl">
        <div className="grid gap-5 sm:grid-cols-2">
          <label className="text-sm font-medium">
            Full name
            <input
              required
              value={form.name}
              onChange={event =>
                setForm(current => ({ ...current, name: event.target.value }))
              }
              className={field}
            />
          </label>
          <label className="text-sm font-medium">
            Email address
            <input
              type="email"
              required
              value={emailEditable ? form.email : account.email}
              disabled={!emailEditable}
              onChange={event =>
                setForm(current => ({ ...current, email: event.target.value }))
              }
              className={`${field} ${emailEditable ? "" : "opacity-60"}`}
            />
            <span className="mt-2 block text-xs font-normal text-[var(--admin-body)]">
              {emailEditable
                ? "Used to sign in. Their enrollments move to the new email too."
                : "Only the Super Admin can change an administrator's email."}
            </span>
          </label>
          <label className="text-sm font-medium">
            Role
            <AdminSelect
              value={form.role}
              disabled={roleLocked}
              onChange={event =>
                setForm(current => ({
                  ...current,
                  role: event.target.value as AppRole,
                }))
              }
            >
              {(roleLocked ? APP_ROLES : assignableRoles).map(role => (
                <option key={role} value={role}>
                  {ROLE_DEFINITIONS[role].label}
                </option>
              ))}
            </AdminSelect>
            <span className="mt-2 block text-xs font-normal text-[var(--admin-body)]">
              {ROLE_DEFINITIONS[form.role]?.description}
            </span>
          </label>
          <label className="flex items-center gap-3 self-start pt-8 text-sm font-medium">
            <input
              type="checkbox"
              checked={form.isActive}
              disabled={isSelf}
              onChange={event =>
                setForm(current => ({
                  ...current,
                  isActive: event.target.checked,
                }))
              }
            />
            Account access enabled
          </label>
        </div>
        <div className="mt-8 flex gap-3 border-t border-[var(--admin-border)] pt-6">
          <button
            className="admin-button admin-button-primary"
            disabled={update.isPending}
          >
            {update.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Check className="h-4 w-4" />
            )}
            Save changes
          </button>
          <button
            type="button"
            onClick={() => navigate(list.href)}
            className="admin-button admin-button-secondary"
          >
            Cancel
          </button>
          {user?.role === "super_admin" && account && !isSelf && (
            <button
              type="button"
              className="admin-button admin-button-secondary ml-auto inline-flex items-center gap-2"
              disabled={remove.isPending}
              onClick={() =>
                confirm(
                  `Delete ${account.name || account.email} for good?\n\nThe account and all their test attempts, answers and results are removed. Enrollment and payment records are kept. This can't be undone.\n\nTo only stop them signing in, turn the account off instead.`
                ) && remove.mutate({ id })
              }
            >
              {remove.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Trash2 className="h-4 w-4 text-red-500" />
              )}
              Delete user
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
