/**
 * The other sales CRM pages: follow-ups queue, dues, reports, course catalogue,
 * activity log, team messages and work hours.
 */
import AdminSelect from "@/components/AdminSelect";
import { useState, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/_core/hooks/useAuth";
import { canAccessSales } from "@shared/roles";
import AdminPageHeader from "@/components/AdminPageHeader";
import {
  Empty,
  FOLLOW_UP_LABEL,
  formatWhen,
  METHOD_LABEL,
  Panel,
  salesField,
  salesLabel,
  SalesTabs,
  Stat,
  StatusPill,
  taka,
  useIsManager,
} from "@/components/salesUi";
import { Link } from "@/lib/router";
import { trpc } from "@/lib/trpc";

function Page({ title, children }: { title: string; children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading)
    return (
      <div className="grid min-h-screen place-items-center">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  if (!canAccessSales(user?.role))
    return (
      <div className="grid min-h-screen place-items-center text-sm">
        Sales access is required.
      </div>
    );
  return (
    <div className="admin-standard-page mx-auto min-h-screen w-full max-w-[1100px] px-6 py-10 sm:px-10 lg:px-12 lg:py-12">
      <AdminPageHeader
        title={title}
        parent={{ label: "Sales", href: "/admin/sales" }}
      />
      <SalesTabs />
      {children}
    </div>
  );
}

const Spinner = () => (
  <div className="grid min-h-[25vh] place-items-center">
    <Loader2 className="h-7 w-7 animate-spin" />
  </div>
);

// ───────── Follow-ups ─────────
export function SalesFollowUps() {
  const manager = useIsManager();
  const [when, setWhen] = useState<"all" | "overdue" | "today" | "upcoming">(
    "today"
  );
  const utils = trpc.useUtils();
  const { data = [], isLoading } = trpc.sales.followUps.useQuery({ when });
  const set = trpc.sales.setFollowUpStatus.useMutation({
    onSuccess: () =>
      Promise.all([
        utils.sales.followUps.invalidate(),
        utils.sales.stats.invalidate(),
      ]),
    onError: e => toast.error(e.message),
  });
  return (
    <Page title="Follow-ups">
      <div className="mb-5 flex gap-1">
        {(["today", "overdue", "upcoming", "all"] as const).map(w => (
          <button
            key={w}
            onClick={() => setWhen(w)}
            className={`rounded-full px-4 py-1.5 text-sm font-medium capitalize ${when === w ? "bg-[var(--admin-heading)] text-[var(--admin-background)]" : "text-[var(--admin-body)]"}`}
          >
            {w}
          </button>
        ))}
      </div>
      {isLoading ? (
        <Spinner />
      ) : !data.length ? (
        <Empty>Nothing to follow up here.</Empty>
      ) : (
        <ul className="divide-y divide-[var(--admin-border)] border-y border-[var(--admin-border)]">
          {data.map(f => (
            <li
              key={f.id}
              className="flex items-center justify-between gap-4 py-4"
            >
              <Link
                href={`/admin/sales/${f.leadId}`}
                className="min-w-0 flex-1"
              >
                <p className="truncate font-medium text-[var(--admin-heading)]">
                  {f.leadName || "No name"}
                </p>
                <p className="truncate text-sm text-[var(--admin-body)]">
                  {FOLLOW_UP_LABEL[f.type]} · {f.phone || "—"}
                  {manager && f.ownerName ? ` · ${f.ownerName}` : ""}
                  {f.note ? ` · ${f.note}` : ""}
                </p>
              </Link>
              <StatusPill status={f.leadStatus} />
              <span
                className={`text-sm ${new Date(f.dueAt) < new Date() ? "text-[var(--admin-failed)]" : "text-[var(--admin-body)]"}`}
              >
                {formatWhen(f.dueAt)}
              </span>
              <button
                className="admin-button admin-button-secondary"
                onClick={() => set.mutate({ id: f.id, status: "COMPLETED" })}
              >
                Done
              </button>
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}

// ───────── Dues ─────────
export function SalesDues() {
  const [search, setSearch] = useState("");
  const manager = useIsManager();
  const { data = [], isLoading } = trpc.sales.dues.useQuery({
    search: search || undefined,
  });
  const total = data.reduce((s, r) => s + Number(r.due ?? 0), 0);
  return (
    <Page title="Dues">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <Stat label={`${data.length} students owe`} value={taka(total)} />
        <input
          className={`${salesField} !mt-0 w-full sm:w-64`}
          placeholder="Search name or phone"
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
      </div>
      {isLoading ? (
        <Spinner />
      ) : !data.length ? (
        <Empty>No outstanding dues.</Empty>
      ) : (
        <ul className="divide-y divide-[var(--admin-border)] border-y border-[var(--admin-border)]">
          {data.map(l => (
            <li key={l.id}>
              <Link
                href={`/admin/sales/${l.id}`}
                className="flex items-center justify-between gap-4 py-4 hover:bg-[var(--admin-card)] sm:px-3"
              >
                <span className="min-w-0">
                  <p className="truncate font-medium text-[var(--admin-heading)]">
                    {l.name || "No name"}
                  </p>
                  <p className="truncate text-sm text-[var(--admin-body)]">
                    {l.rawPhone || "—"} · {l.courseName || "—"}
                    {manager && l.ownerName ? ` · ${l.ownerName}` : ""}
                  </p>
                </span>
                <span className="text-right text-sm text-[var(--admin-body)]">
                  Paid {taka(l.paid)} of {taka(l.courseFee)}
                  <strong className="ml-3 text-base text-[var(--admin-heading)]">
                    {taka(l.due)}
                  </strong>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}

// ───────── Reports ─────────
const iso = (d: Date) => d.toISOString().slice(0, 10);
export function SalesReports() {
  const manager = useIsManager();
  const today = new Date();
  const [from, setFrom] = useState(
    iso(new Date(today.getFullYear(), today.getMonth(), 1))
  );
  const [to, setTo] = useState(iso(today));
  const { data, isLoading } = trpc.sales.financials.useQuery({
    from: new Date(`${from}T00:00:00+06:00`),
    to: new Date(`${to}T00:00:00+06:00`),
  });
  const { data: team = [] } = trpc.sales.teamPerformance.useQuery(undefined, {
    enabled: manager,
  });
  return (
    <Page title="Reports">
      <div className="mb-8 grid max-w-[520px] gap-5 sm:grid-cols-2">
        <label className={salesLabel}>
          From
          <input
            type="date"
            className={salesField}
            value={from}
            onChange={e => setFrom(e.target.value)}
          />
        </label>
        <label className={salesLabel}>
          To
          <input
            type="date"
            className={salesField}
            value={to}
            onChange={e => setTo(e.target.value)}
          />
        </label>
      </div>
      {isLoading || !data ? (
        <Spinner />
      ) : (
        <>
          <div className="mb-10 grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Stat label="Collected" value={taka(data.collected)} />
            <Stat label="Enrollments" value={data.enrollments} />
            <Stat label="Agreed fees" value={taka(data.agreedFees)} />
            <Stat label="Discounts" value={taka(data.discounts)} />
          </div>
          <div className="grid gap-8 lg:grid-cols-2">
            <Panel
              title="By method"
              description="Money collected per payment method"
            >
              <ul className="divide-y divide-[var(--admin-border)] text-sm">
                {data.byMethod.map(r => (
                  <li key={r.method} className="flex justify-between py-3">
                    {METHOD_LABEL[r.method]}{" "}
                    <strong className="text-[var(--admin-heading)]">
                      {taka(r.total)}
                    </strong>
                  </li>
                ))}
                {!data.byMethod.length && (
                  <li className="py-3 text-[var(--admin-body)]">
                    No payments in this range.
                  </li>
                )}
              </ul>
            </Panel>
            <Panel title="By day" description="Money collected each day">
              <ul className="divide-y divide-[var(--admin-border)] text-sm">
                {data.byDay.map(r => (
                  <li key={r.day} className="flex justify-between py-3">
                    {r.day}{" "}
                    <strong className="text-[var(--admin-heading)]">
                      {taka(r.total)}
                    </strong>
                  </li>
                ))}
                {!data.byDay.length && (
                  <li className="py-3 text-[var(--admin-body)]">
                    No payments in this range.
                  </li>
                )}
              </ul>
            </Panel>
            {manager && (
              <Panel
                title="By sales member"
                description="Who collected the money"
                className="lg:col-span-2"
              >
                <ul className="divide-y divide-[var(--admin-border)] text-sm">
                  {data.byOwner.map(r => (
                    <li
                      key={r.id ?? "none"}
                      className="flex justify-between py-3"
                    >
                      {r.name || "Unassigned"}{" "}
                      <strong className="text-[var(--admin-heading)]">
                        {taka(r.total)}
                      </strong>
                    </li>
                  ))}
                  {!data.byOwner.length && (
                    <li className="py-3 text-[var(--admin-body)]">
                      No payments in this range.
                    </li>
                  )}
                </ul>
              </Panel>
            )}
          </div>
        </>
      )}
      {manager && team.length > 0 && (
        <div className="mt-10">
          <h2 className="mb-1 font-display text-lg font-semibold text-[var(--admin-heading)]">
            Team today and this month
          </h2>
          <div className="admin-list-table-wrap">
            <table className="admin-list-table min-w-[640px]">
              <thead>
                <tr>
                  <th>Member</th>
                  <th>Leads</th>
                  <th>Calls today</th>
                  <th>Overdue</th>
                  <th>Enrolled</th>
                  <th>Collected</th>
                </tr>
              </thead>
              <tbody>
                {team.map(m => (
                  <tr key={m.id}>
                    <td className="font-semibold text-[var(--admin-heading)]">
                      {m.name || m.email}
                    </td>
                    <td>{m.leads}</td>
                    <td>{m.callsToday}</td>
                    <td>{m.overdueFollowUps}</td>
                    <td>{m.enrolledThisMonth}</td>
                    <td>{taka(m.collectedThisMonth)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Page>
  );
}

// ───────── Courses ─────────
export function SalesCourses() {
  const manager = useIsManager();
  const utils = trpc.useUtils();
  const { data = [], isLoading } = trpc.sales.courses.useQuery({ all: true });
  const [form, setForm] = useState({
    id: 0,
    name: "",
    category: "IELTS",
    defaultFee: "",
    offerFee: "",
    duration: "",
    classSchedule: "",
    modeAvailable: "Both" as "Online" | "Offline" | "Both",
    batchInfo: "",
    description: "",
    isActive: true,
  });
  const reset = () =>
    setForm({
      id: 0,
      name: "",
      category: "IELTS",
      defaultFee: "",
      offerFee: "",
      duration: "",
      classSchedule: "",
      modeAvailable: "Both",
      batchInfo: "",
      description: "",
      isActive: true,
    });
  const save = trpc.sales.saveCourse.useMutation({
    onSuccess: async () => {
      await utils.sales.courses.invalidate();
      toast.success("Course saved");
      reset();
    },
    onError: e => toast.error(e.message),
  });
  return (
    <Page title="Courses">
      {isLoading ? (
        <Spinner />
      ) : (
        <ul className="divide-y divide-[var(--admin-border)] border-y border-[var(--admin-border)]">
          {data.map(c => (
            <li
              key={c.id}
              className="flex items-start justify-between gap-4 py-4"
            >
              <span className="min-w-0">
                <p
                  className={`font-medium ${c.isActive ? "text-[var(--admin-heading)]" : "text-[var(--admin-body)] line-through"}`}
                >
                  {c.name}
                </p>
                <p className="text-sm text-[var(--admin-body)]">
                  {c.category} · {c.modeAvailable}
                  {c.duration ? ` · ${c.duration}` : ""}
                  {c.classSchedule ? ` · ${c.classSchedule}` : ""}
                </p>
                {c.description && (
                  <p className="mt-1 text-sm text-[var(--admin-body)]">
                    {c.description}
                  </p>
                )}
              </span>
              <span className="shrink-0 text-right text-sm">
                {c.offerFee ? (
                  <>
                    <strong className="text-[var(--admin-heading)]">
                      {taka(c.offerFee)}
                    </strong>{" "}
                    <span className="text-[var(--admin-body)] line-through">
                      {taka(c.defaultFee)}
                    </span>
                  </>
                ) : (
                  <strong className="text-[var(--admin-heading)]">
                    {taka(c.defaultFee)}
                  </strong>
                )}
                {manager && (
                  <button
                    className="admin-button admin-button-secondary ml-3"
                    onClick={() =>
                      setForm({
                        id: c.id,
                        name: c.name,
                        category: c.category,
                        defaultFee: c.defaultFee ?? "",
                        offerFee: c.offerFee ?? "",
                        duration: c.duration ?? "",
                        classSchedule: c.classSchedule ?? "",
                        modeAvailable: c.modeAvailable as
                          "Online" | "Offline" | "Both",
                        batchInfo: c.batchInfo ?? "",
                        description: c.description ?? "",
                        isActive: c.isActive,
                      })
                    }
                  >
                    Edit
                  </button>
                )}
              </span>
            </li>
          ))}
          {!data.length && (
            <li className="py-8 text-center text-[var(--admin-body)]">
              No courses yet.
            </li>
          )}
        </ul>
      )}
      {manager && (
        <form
          className="mt-8 grid gap-4 sm:grid-cols-2"
          onSubmit={e => {
            e.preventDefault();
            save.mutate({
              id: form.id || undefined,
              name: form.name,
              category: form.category,
              defaultFee:
                form.defaultFee === "" ? null : Number(form.defaultFee),
              offerFee: form.offerFee === "" ? null : Number(form.offerFee),
              duration: form.duration,
              classSchedule: form.classSchedule,
              modeAvailable: form.modeAvailable,
              batchInfo: form.batchInfo,
              description: form.description,
              isActive: form.isActive,
            });
          }}
        >
          <h2 className="font-semibold text-[var(--admin-heading)] sm:col-span-2">
            {form.id ? "Edit course" : "Add a course"}
          </h2>
          <label className={salesLabel}>
            Name
            <input
              required
              className={salesField}
              value={form.name}
              onChange={e => setForm({ ...form, name: e.target.value })}
            />
          </label>
          <label className={salesLabel}>
            Category
            <AdminSelect
              className="mt-2"
              value={form.category}
              onChange={e => setForm({ ...form, category: e.target.value })}
            >
              {["IELTS", "Spoken English", "Immigration", "Other"].map(c => (
                <option key={c}>{c}</option>
              ))}
            </AdminSelect>
          </label>
          <label className={salesLabel}>
            Fee (BDT)
            <input
              type="number"
              min="0"
              className={salesField}
              value={form.defaultFee}
              onChange={e => setForm({ ...form, defaultFee: e.target.value })}
            />
          </label>
          <label className={salesLabel}>
            Offer fee (BDT)
            <input
              type="number"
              min="0"
              className={salesField}
              value={form.offerFee}
              onChange={e => setForm({ ...form, offerFee: e.target.value })}
            />
          </label>
          <label className={salesLabel}>
            Duration
            <input
              className={salesField}
              value={form.duration}
              onChange={e => setForm({ ...form, duration: e.target.value })}
            />
          </label>
          <label className={salesLabel}>
            Class schedule
            <input
              className={salesField}
              value={form.classSchedule}
              onChange={e =>
                setForm({ ...form, classSchedule: e.target.value })
              }
            />
          </label>
          <label className={salesLabel}>
            Mode
            <AdminSelect
              className="mt-2"
              value={form.modeAvailable}
              onChange={e =>
                setForm({
                  ...form,
                  modeAvailable: e.target.value as typeof form.modeAvailable,
                })
              }
            >
              {["Both", "Online", "Offline"].map(m => (
                <option key={m}>{m}</option>
              ))}
            </AdminSelect>
          </label>
          <label className={salesLabel}>
            Batch info
            <input
              className={salesField}
              value={form.batchInfo}
              onChange={e => setForm({ ...form, batchInfo: e.target.value })}
            />
          </label>
          <label className={`${salesLabel} sm:col-span-2`}>
            Description
            <textarea
              rows={3}
              className={salesField}
              value={form.description}
              onChange={e => setForm({ ...form, description: e.target.value })}
            />
          </label>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={e => setForm({ ...form, isActive: e.target.checked })}
            />{" "}
            Available to sell
          </label>
          <div className="flex gap-3 sm:col-span-2">
            <button className="admin-primary-button" disabled={save.isPending}>
              Save course
            </button>
            {form.id > 0 && (
              <button
                type="button"
                className="admin-button admin-button-secondary"
                onClick={reset}
              >
                Cancel
              </button>
            )}
          </div>
        </form>
      )}
    </Page>
  );
}

// ───────── Activity ─────────
export function SalesActivity() {
  const [page, setPage] = useState(1);
  const { data = [], isLoading } = trpc.sales.activity.useQuery({ page });
  return (
    <Page title="Activity">
      {isLoading ? (
        <Spinner />
      ) : !data.length ? (
        <Empty>No activity yet.</Empty>
      ) : (
        <ul className="divide-y divide-[var(--admin-border)] border-y border-[var(--admin-border)] text-sm">
          {data.map(a => (
            <li key={a.id} className="py-3">
              <Link
                href={`/admin/sales/${a.leadId}`}
                className="font-medium text-[var(--admin-heading)] hover:underline"
              >
                {a.leadName || "Lead"}
              </Link>{" "}
              <span className="text-[var(--admin-heading)]">{a.summary}</span>
              <span className="text-[var(--admin-body)]">
                {" "}
                · {a.actorName || "System"} · {formatWhen(a.occurredAt)}
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-6 flex justify-between text-sm">
        <button
          className="admin-button admin-button-secondary disabled:opacity-40"
          disabled={page <= 1}
          onClick={() => setPage(p => p - 1)}
        >
          Newer
        </button>
        <button
          className="admin-button admin-button-secondary disabled:opacity-40"
          disabled={data.length < 50}
          onClick={() => setPage(p => p + 1)}
        >
          Older
        </button>
      </div>
    </Page>
  );
}

// ───────── Messages ─────────
export function SalesMessages() {
  const manager = useIsManager();
  const utils = trpc.useUtils();
  const { data = [], isLoading } = trpc.sales.messages.useQuery();
  const { data: team = [] } = trpc.sales.team.useQuery(undefined, {
    enabled: manager,
  });
  const [form, setForm] = useState({
    target: "ALL" as "ALL" | "SPECIFIC",
    recipientId: "",
    title: "",
    body: "",
    priority: "NORMAL" as "NORMAL" | "IMPORTANT" | "URGENT",
  });
  const send = trpc.sales.sendMessage.useMutation({
    onSuccess: async () => {
      await utils.sales.messages.invalidate();
      toast.success("Sent");
      setForm({ ...form, title: "", body: "" });
    },
    onError: e => toast.error(e.message),
  });
  const read = trpc.sales.markMessagesRead.useMutation({
    onSuccess: () => utils.sales.messages.invalidate(),
  });
  const unread = data
    .filter(m => !m.readAt && m.senderId !== undefined)
    .map(m => m.id);
  return (
    <Page title="Messages">
      {manager && (
        <form
          className="mb-8 grid gap-3 sm:grid-cols-2"
          onSubmit={e => {
            e.preventDefault();
            send.mutate({
              target: form.target,
              recipientId: form.recipientId ? Number(form.recipientId) : null,
              title: form.title,
              body: form.body,
              priority: form.priority,
            });
          }}
        >
          <AdminSelect
            value={form.target}
            onChange={e =>
              setForm({ ...form, target: e.target.value as typeof form.target })
            }
          >
            <option value="ALL">Everyone on the sales team</option>
            <option value="SPECIFIC">One person</option>
          </AdminSelect>
          {form.target === "SPECIFIC" ? (
            <AdminSelect
              value={form.recipientId}
              onChange={e => setForm({ ...form, recipientId: e.target.value })}
            >
              <option value="">Choose a person</option>
              {team.map(m => (
                <option key={m.id} value={m.id}>
                  {m.name || m.email}
                </option>
              ))}
            </AdminSelect>
          ) : (
            <AdminSelect
              value={form.priority}
              onChange={e =>
                setForm({
                  ...form,
                  priority: e.target.value as typeof form.priority,
                })
              }
            >
              <option value="NORMAL">Normal</option>
              <option value="IMPORTANT">Important</option>
              <option value="URGENT">Urgent</option>
            </AdminSelect>
          )}
          <input
            className={`${salesField} !mt-0 sm:col-span-2`}
            placeholder="Title (optional)"
            value={form.title}
            onChange={e => setForm({ ...form, title: e.target.value })}
          />
          <textarea
            required
            rows={3}
            className={`${salesField} !mt-0 sm:col-span-2`}
            placeholder="Message"
            value={form.body}
            onChange={e => setForm({ ...form, body: e.target.value })}
          />
          <div className="sm:col-span-2">
            <button className="admin-primary-button" disabled={send.isPending}>
              Send
            </button>
          </div>
        </form>
      )}
      {!manager && unread.length > 0 && (
        <button
          className="admin-button admin-button-secondary mb-4"
          onClick={() => read.mutate({ ids: unread })}
        >
          Mark all as read
        </button>
      )}
      {isLoading ? (
        <Spinner />
      ) : !data.length ? (
        <Empty>No messages.</Empty>
      ) : (
        <ul className="divide-y divide-[var(--admin-border)] border-y border-[var(--admin-border)]">
          {data.map(m => (
            <li key={m.id} className="py-4">
              <p className="flex items-center gap-2 text-sm text-[var(--admin-body)]">
                <strong className="text-[var(--admin-heading)]">
                  {m.title || "Message"}
                </strong>
                {m.priority !== "NORMAL" && (
                  <span className="text-[var(--admin-warning)]">
                    {m.priority.toLowerCase()}
                  </span>
                )}
                <span>
                  · {m.senderName || "Admin"} · {formatWhen(m.createdAt)}
                </span>
                {!manager && !m.readAt && (
                  <span className="text-[var(--admin-primary)]">new</span>
                )}
              </p>
              <p className="mt-1 whitespace-pre-wrap text-[var(--admin-heading)]">
                {m.body}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}

// ───────── Work hours ─────────
export function SalesWorkHours() {
  const [days, setDays] = useState(7);
  const { data = [], isLoading } = trpc.sales.workHours.useQuery({ days });
  const people = [...new Map(data.map(r => [r.userId, r.name])).entries()];
  const dayList = [...new Set(data.map(r => r.day))].sort().reverse();
  const fmt = (mins: number) =>
    `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, "0")}m`;
  return (
    <Page title="Work hours">
      <div className="mb-5 flex items-center gap-3 text-sm">
        <span className="text-[var(--admin-body)]">Last</span>
        {[7, 14, 30].map(n => (
          <button
            key={n}
            onClick={() => setDays(n)}
            className={`rounded-full px-4 py-1.5 font-medium ${days === n ? "bg-[var(--admin-heading)] text-[var(--admin-background)]" : "text-[var(--admin-body)]"}`}
          >
            {n} days
          </button>
        ))}
      </div>
      <p className="mb-4 text-xs text-[var(--admin-body)]">
        Time is counted while the CRM is open and the tab is visible. Imported
        history is included.
      </p>
      {isLoading ? (
        <Spinner />
      ) : !data.length ? (
        <Empty>No time recorded yet.</Empty>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[480px] text-sm">
            <thead className="text-left text-[var(--admin-body)]">
              <tr>
                <th className="py-2">Day</th>
                {people.map(([id, name]) => (
                  <th key={id}>{name || `User ${id}`}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--admin-border)]">
              {dayList.map(day => (
                <tr key={day}>
                  <td className="py-2 font-medium text-[var(--admin-heading)]">
                    {day}
                  </td>
                  {people.map(([id]) => {
                    const row = data.find(
                      r => r.day === day && r.userId === id
                    );
                    return <td key={id}>{row ? fmt(row.minutes) : "—"}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Page>
  );
}
