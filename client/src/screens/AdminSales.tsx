/**
 * AdminSales: the sales CRM lead list (/admin/sales).
 * Sales members see their own leads (plus the unassigned pool to claim from);
 * Admin and Super Admin see everyone's.
 */
import AdminSelect from "@/components/AdminSelect";
import { useState, type FormEvent } from "react";
import { Download, Loader2, Plus, Search, X } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/_core/hooks/useAuth";
import { canAccessSales } from "@shared/roles";
import {
  LEAD_MODES,
  LEAD_PRIORITIES,
  LEAD_SOURCES,
  LEAD_STATUSES,
  LEAD_TYPES,
} from "@shared/crm";
import AdminPageHeader from "@/components/AdminPageHeader";
import AdminFilterDrawer, {
  AdminFilterButton,
  type FilterGroup,
  type FilterSelection,
} from "@/components/AdminFilterDrawer";
import {
  Empty,
  formatWhen,
  salesField,
  salesLabel,
  SalesTabs,
  Stat,
  StatusPill,
  taka,
  useIsManager,
} from "@/components/salesUi";
import WhatsAppSendModal from "@/components/WhatsAppSendModal";
import { Link, useLocation } from "@/lib/router";
import { trpc } from "@/lib/trpc";

function AddLead({ onClose }: { onClose: () => void }) {
  const manager = useIsManager();
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();
  const { data: courses = [] } = trpc.sales.courses.useQuery();
  const { data: team = [] } = trpc.sales.team.useQuery(undefined, {
    enabled: manager,
  });
  const [form, setForm] = useState({
    name: "",
    phone: "",
    whatsappUsername: "",
    address: "",
    leadSource: "",
    leadType: "IELTS",
    courseId: "",
    mode: "",
    priority: "",
    note: "",
    assignedToId: "",
  });
  const set = (key: keyof typeof form, value: string) =>
    setForm(c => ({ ...c, [key]: value }));
  const create = trpc.sales.create.useMutation({
    onSuccess: async ({ id }) => {
      await Promise.all([
        utils.sales.list.invalidate(),
        utils.sales.stats.invalidate(),
      ]);
      toast.success("Lead added");
      navigate(`/admin/sales/${id}`);
    },
    onError: e => toast.error(e.message),
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    create.mutate({
      name: form.name,
      phone: form.phone,
      whatsappUsername: form.whatsappUsername,
      address: form.address,
      leadSource: form.leadSource,
      leadType: form.leadType as (typeof LEAD_TYPES)[number],
      courseId: form.courseId ? Number(form.courseId) : null,
      mode: (form.mode || null) as (typeof LEAD_MODES)[number] | null,
      priority: (form.priority || null) as
        (typeof LEAD_PRIORITIES)[number] | null,
      note: form.note,
      assignedToId: form.assignedToId ? Number(form.assignedToId) : null,
    });
  };
  const select = (
    label: string,
    key: keyof typeof form,
    options: readonly string[],
    blank = "—"
  ) => (
    <label className={salesLabel}>
      {label}
      <AdminSelect
        className="mt-2"
        value={form[key]}
        onChange={e => set(key, e.target.value)}
      >
        <option value="">{blank}</option>
        {options.map(o => (
          <option key={o}>{o}</option>
        ))}
      </AdminSelect>
    </label>
  );
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Add lead"
    >
      <form
        onSubmit={submit}
        className="max-h-[92vh] w-full max-w-[560px] overflow-y-auto rounded-t-[20px] bg-[var(--admin-background)] p-6 sm:rounded-[var(--radius-card)]"
      >
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-xl font-semibold text-[var(--admin-heading)]">
            Add lead
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="admin-icon-button"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={salesLabel}>
            Name
            <input
              className={salesField}
              value={form.name}
              onChange={e => set("name", e.target.value)}
            />
          </label>
          <label className={salesLabel}>
            Phone
            <input
              inputMode="tel"
              className={salesField}
              value={form.phone}
              onChange={e => set("phone", e.target.value)}
              placeholder="01XXXXXXXXX"
            />
          </label>
          <label className={salesLabel}>
            WhatsApp username
            <input
              className={salesField}
              value={form.whatsappUsername}
              onChange={e => set("whatsappUsername", e.target.value)}
              placeholder="If there is no phone"
            />
          </label>
          {select("Source", "leadSource", LEAD_SOURCES)}
          {select("Type", "leadType", LEAD_TYPES, "IELTS")}
          <label className={salesLabel}>
            Course
            <AdminSelect
              className="mt-2"
              value={form.courseId}
              onChange={e => set("courseId", e.target.value)}
            >
              <option value="">Not decided</option>
              {courses.map(c => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </AdminSelect>
          </label>
          {select("Mode", "mode", LEAD_MODES)}
          {select("Priority", "priority", LEAD_PRIORITIES)}
          <label className={`${salesLabel} sm:col-span-2`}>
            Address
            <input
              className={salesField}
              value={form.address}
              onChange={e => set("address", e.target.value)}
            />
          </label>
          {manager && (
            <label className={`${salesLabel} sm:col-span-2`}>
              Assign to
              <AdminSelect
                className="mt-2"
                value={form.assignedToId}
                onChange={e => set("assignedToId", e.target.value)}
              >
                <option value="">Me</option>
                {team.map(m => (
                  <option key={m.id} value={m.id}>
                    {m.name || m.email}
                  </option>
                ))}
              </AdminSelect>
            </label>
          )}
          <label className={`${salesLabel} sm:col-span-2`}>
            First note
            <textarea
              rows={3}
              className={salesField}
              value={form.note}
              onChange={e => set("note", e.target.value)}
            />
          </label>
        </div>
        <button
          disabled={create.isPending}
          className="admin-primary-button mt-6 w-full justify-center"
        >
          {create.isPending ? "Adding…" : "Add lead"}
        </button>
      </form>
    </div>
  );
}

function IncomingTransfers() {
  const { data = [] } = trpc.sales.unseenTransfers.useQuery();
  const utils = trpc.useUtils();
  const ack = trpc.sales.acknowledgeTransfers.useMutation({
    onSuccess: () =>
      Promise.all([
        utils.sales.unseenTransfers.invalidate(),
        utils.sales.stats.invalidate(),
      ]),
  });
  if (!data.length) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Leads transferred to you"
    >
      <div className="max-h-[80vh] w-full max-w-[480px] overflow-y-auto rounded-[var(--radius-card)] bg-[var(--admin-background)] p-6">
        <h2 className="text-lg font-semibold text-[var(--admin-heading)]">
          {data.length} lead{data.length > 1 ? "s" : ""} transferred to you
        </h2>
        <ul className="mt-4 divide-y divide-[var(--admin-border)] text-sm">
          {data.map(t => (
            <li key={t.id} className="py-3">
              <Link
                href={`/admin/sales/${t.leadId}`}
                className="font-medium text-[var(--admin-heading)] hover:underline"
              >
                {t.leadName || "No name"}
              </Link>
              <p className="text-[var(--admin-body)]">
                {t.phone} · from {t.byName || "—"}
                {t.note ? ` · ${t.note}` : ""}
              </p>
            </li>
          ))}
        </ul>
        <button
          className="admin-primary-button mt-5 w-full justify-center"
          onClick={() => ack.mutate()}
        >
          Got it
        </button>
      </div>
    </div>
  );
}

export default function AdminSales() {
  const { user, loading: authLoading } = useAuth();
  const manager = useIsManager();
  const utils = trpc.useUtils();
  const [view, setView] = useState<"mine" | "pool" | "archived">("mine");
  const [filters, setFilters] = useState<FilterSelection>({});
  const [filterOpen, setFilterOpen] = useState(false);
  const [followUp, setFollowUp] = useState<"" | "today" | "overdue">("");
  const status = filters.status?.[0] ?? "";
  const source = filters.source?.[0] ?? "";
  const leadType = filters.leadType?.[0] ?? "";
  const ownerId = filters.owner?.[0] ?? "";
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState<number[]>([]);
  const [moveTo, setMoveTo] = useState("");
  const [waOpen, setWaOpen] = useState(false);
  const enabled = canAccessSales(user?.role);
  const { data: stats } = trpc.sales.stats.useQuery(undefined, { enabled });
  const { data: team = [] } = trpc.sales.team.useQuery(undefined, { enabled });
  const { data, isLoading } = trpc.sales.list.useQuery(
    {
      status: status || undefined,
      source: source || undefined,
      leadType: leadType || undefined,
      search: search || undefined,
      ownerId: manager && ownerId !== "" ? Number(ownerId) : undefined,
      pool: view === "pool" && !manager,
      archived: view === "archived",
      followUp: followUp || undefined,
      page,
    },
    { enabled }
  );
  const refresh = () =>
    Promise.all([
      utils.sales.list.invalidate(),
      utils.sales.stats.invalidate(),
    ]);
  const transfer = trpc.sales.transfer.useMutation({
    onSuccess: async r => {
      toast.success(`${r.moved} lead${r.moved === 1 ? "" : "s"} transferred`);
      setPicked([]);
      setMoveTo("");
      await refresh();
    },
    onError: e => toast.error(e.message),
  });
  const archive = trpc.sales.setArchived.useMutation({
    onSuccess: async r => {
      toast.success(`${r.count} lead${r.count === 1 ? "" : "s"} updated`);
      setPicked([]);
      await refresh();
    },
    onError: e => toast.error(e.message),
  });
  const claim = trpc.sales.claim.useMutation({
    onSuccess: async () => {
      toast.success("Lead is yours now");
      await refresh();
    },
    onError: e => toast.error(e.message),
  });
  const exportCsv = trpc.sales.exportCsv.useMutation({
    onSuccess: ({ csv }) => {
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `leads-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    },
    onError: e => toast.error(e.message),
  });

  if (authLoading)
    return (
      <div className="grid min-h-screen place-items-center">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  if (!enabled)
    return (
      <div className="grid min-h-screen place-items-center text-sm">
        Sales access is required.
      </div>
    );

  const totalPages = data
    ? Math.max(1, Math.ceil(data.total / data.pageSize))
    : 1;
  const reset = (fn: () => void) => {
    fn();
    setPage(1);
    setPicked([]);
  };
  const toggle = (id: number) =>
    setPicked(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id]));
  const rows = data?.rows ?? [];
  const group = (
    key: string,
    title: string,
    options: Array<[string, string, number?]>
  ): FilterGroup => ({
    key,
    title,
    options: options.map(([value, label, count]) => ({
      value,
      label,
      count: count ?? 0,
    })),
  });
  const filterGroups: FilterGroup[] = [
    group(
      "status",
      "Status",
      LEAD_STATUSES.map(v => [v, v, stats?.byStatus[v] ?? 0])
    ),
    group(
      "leadType",
      "Type",
      LEAD_TYPES.map(v => [v, v])
    ),
    group(
      "source",
      "Source",
      LEAD_SOURCES.map(v => [v, v])
    ),
    ...(manager
      ? [
          group("owner", "Owner", [
            ["0", "Unassigned"],
            ...team.map(
              m => [String(m.id), m.name || m.email || ""] as [string, string]
            ),
          ]),
        ]
      : []),
  ];
  // The server filters on one value per group, so choosing another replaces the earlier one.
  const onFilters = (next: FilterSelection) =>
    reset(() =>
      setFilters(
        Object.fromEntries(
          Object.entries(next).map(([k, v]) => [k, v.slice(-1)])
        )
      )
    );

  return (
    <div className="admin-standard-page mx-auto min-h-screen w-full max-w-[1100px] px-6 py-10 sm:px-10 lg:px-12 lg:py-12">
      <AdminPageHeader
        title="Sales"
        action={
          <div className="flex items-center gap-2">
            <AdminFilterButton
              label="Filter leads"
              selection={filters}
              onClick={() => setFilterOpen(true)}
            />
            <button
              type="button"
              onClick={() => exportCsv.mutate()}
              className="admin-icon-button"
              aria-label="Export leads"
            >
              <Download className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="admin-primary-button"
            >
              <Plus className="h-4 w-4" /> Add lead
            </button>
          </div>
        }
      />
      <SalesTabs />

      <div className="mb-8 grid grid-cols-2 gap-6 sm:grid-cols-5">
        <Stat label="Calls today" value={stats?.callsToday ?? "—"} />
        <Stat
          label="Due today"
          value={stats?.followUpsDueToday ?? "—"}
          onClick={() => reset(() => setFollowUp("today"))}
        />
        <Stat
          label="Overdue"
          value={stats?.followUpsOverdue ?? "—"}
          onClick={() => reset(() => setFollowUp("overdue"))}
        />
        <Stat
          label="Enrolled this month"
          value={stats?.enrolledThisMonth ?? "—"}
        />
        <Stat
          label="Collected this month"
          value={stats ? taka(stats.collectedThisMonth) : "—"}
        />
      </div>

      <div className="mb-4 flex gap-1" role="tablist">
        {(
          [
            ["mine", manager ? "All leads" : "My leads"],
            ...(manager ? [] : [["pool", "Unassigned pool"]]),
            ["archived", "Archived"],
          ] as Array<[typeof view, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            role="tab"
            aria-selected={view === key}
            onClick={() => reset(() => setView(key))}
            className={`rounded-full px-4 py-1.5 text-sm font-medium ${view === key ? "bg-[var(--admin-heading)] text-[var(--admin-background)]" : "text-[var(--admin-body)]"}`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="relative min-w-[200px] flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--admin-body)]" />
          <input
            value={search}
            onChange={e => reset(() => setSearch(e.target.value))}
            placeholder="Name, phone or ID"
            className={`${salesField} !mt-0 pl-9`}
          />
        </div>
        {followUp && (
          <button
            type="button"
            onClick={() => reset(() => setFollowUp(""))}
            className="inline-flex items-center gap-1 text-sm text-[var(--admin-body)] hover:text-[var(--admin-heading)]"
          >
            {followUp === "today" ? "Due today" : "Overdue"}{" "}
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {filterOpen && (
        <AdminFilterDrawer
          title="Filter leads"
          groups={filterGroups}
          selection={filters}
          onChange={onFilters}
          onClose={() => setFilterOpen(false)}
          resultCount={data?.total}
        />
      )}

      {picked.length > 0 && (
        <div className="sticky top-2 z-10 mb-4 flex flex-wrap items-center gap-3 rounded-[var(--radius-control)] border border-[var(--admin-border)] bg-[var(--admin-card)] p-3 text-sm">
          <strong>{picked.length} selected</strong>
          <AdminSelect
            value={moveTo}
            onChange={e => setMoveTo(e.target.value)}
            className="w-56"
            aria-label="Transfer to"
          >
            <option value="">Transfer to…</option>
            {team.map(m => (
              <option key={m.id} value={m.id}>
                {m.name || m.email}
              </option>
            ))}
          </AdminSelect>
          <button
            className="admin-button admin-button-secondary"
            disabled={!moveTo || transfer.isPending}
            onClick={() =>
              transfer.mutate({ leadIds: picked, toId: Number(moveTo) })
            }
          >
            Transfer
          </button>
          <button
            className="admin-button admin-button-secondary"
            disabled={archive.isPending}
            onClick={() =>
              archive.mutate({ leadIds: picked, archived: view !== "archived" })
            }
          >
            {view === "archived" ? "Reopen" : "Archive"}
          </button>
          {manager && (
            <button
              className="admin-button admin-button-secondary"
              onClick={() => setWaOpen(true)}
            >
              WhatsApp
            </button>
          )}
          <button
            className="ml-auto text-[var(--admin-body)]"
            onClick={() => setPicked([])}
          >
            Clear
          </button>
        </div>
      )}

      {isLoading ? (
        <div className="grid min-h-[30vh] place-items-center">
          <Loader2 className="h-7 w-7 animate-spin" />
        </div>
      ) : !rows.length ? (
        <Empty>No leads here yet.</Empty>
      ) : (
        <div className="admin-list-table-wrap">
          <table className="admin-list-table min-w-[820px]">
            <thead>
              <tr>
                {view !== "pool" && (
                  <th className="w-8">
                    <span className="sr-only">Select</span>
                  </th>
                )}
                <th>Lead</th>
                <th>Status</th>
                <th>Next follow-up</th>
                <th>Due</th>
                <th>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map(lead => {
                const overdue =
                  lead.nextFollowupAt &&
                  new Date(lead.nextFollowupAt) < new Date();
                const inPool = view === "pool";
                return (
                  <tr key={lead.id}>
                    {!inPool && (
                      <td>
                        <input
                          type="checkbox"
                          className="h-4 w-4"
                          checked={picked.includes(lead.id)}
                          onChange={() => toggle(lead.id)}
                          aria-label={`Select ${lead.name || lead.externalLeadId}`}
                        />
                      </td>
                    )}
                    <td>
                      <Link
                        href={`/admin/sales/${lead.id}`}
                        className="block min-w-0"
                      >
                        <p className="font-semibold text-[var(--admin-heading)]">
                          {lead.name || "No name"}{" "}
                          <span className="text-xs font-normal text-[var(--admin-body)]">
                            {lead.externalLeadId}
                          </span>
                        </p>
                        <p className="mt-0.5 text-xs text-[var(--admin-body)]">
                          {lead.rawPhone || lead.whatsappUsername || "—"}
                          {lead.courseName ? ` · ${lead.courseName}` : ""}
                          {manager && lead.ownerName
                            ? ` · ${lead.ownerName}`
                            : ""}
                        </p>
                      </Link>
                    </td>
                    <td>
                      <StatusPill status={lead.status} />
                    </td>
                    <td
                      className={
                        overdue ? "!text-[var(--admin-failed)]" : undefined
                      }
                    >
                      {lead.nextFollowupAt
                        ? formatWhen(lead.nextFollowupAt)
                        : "—"}
                    </td>
                    <td>
                      {lead.status === "Enrolled" && Number(lead.due) > 0
                        ? taka(lead.due)
                        : "—"}
                    </td>
                    <td>
                      {inPool && (
                        <button
                          className="admin-button admin-button-secondary"
                          disabled={claim.isPending}
                          onClick={() => claim.mutate({ leadId: lead.id })}
                        >
                          Claim
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {totalPages > 1 && (
        <div className="mt-6 flex items-center justify-between text-sm text-[var(--admin-body)]">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage(p => p - 1)}
            className="admin-button admin-button-secondary disabled:opacity-40"
          >
            Previous
          </button>
          <span>
            Page {page} of {totalPages} · {data?.total} leads
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage(p => p + 1)}
            className="admin-button admin-button-secondary disabled:opacity-40"
          >
            Next
          </button>
        </div>
      )}
      {adding && <AddLead onClose={() => setAdding(false)} />}
      {waOpen && (
        <WhatsAppSendModal
          leadIds={picked}
          onClose={() => setWaOpen(false)}
          onSent={() => utils.sales.list.invalidate()}
        />
      )}
      <IncomingTransfers />
    </div>
  );
}
