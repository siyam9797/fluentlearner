/**
 * AdminSalesLead: one lead (/admin/sales/:id): calls, follow-ups, notes, enrollment,
 * payments, details, transfer and the activity timeline.
 */
import AdminSelect from "@/components/AdminSelect";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Check, Loader2, MessageCircle, Phone, X } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/_core/hooks/useAuth";
import { canAccessSales } from "@shared/roles";
import {
  CALL_OUTCOMES,
  FOLLOW_UP_TYPES,
  LEAD_MODES,
  LEAD_PRIORITIES,
  LEAD_SOURCES,
  LEAD_STATUSES,
  LEAD_TYPES,
  PAYMENT_ENTRY_TYPES,
  PAYMENT_METHODS,
} from "@shared/crm";
import AdminPageHeader from "@/components/AdminPageHeader";
import {
  CALL_LABEL,
  dateInputValue,
  FOLLOW_UP_LABEL,
  formatWhen,
  METHOD_LABEL,
  salesField,
  salesLabel,
  SalesTabs,
  StatusPill,
  taka,
  useIsManager,
} from "@/components/salesUi";
import { trpc } from "@/lib/trpc";

function Section({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className="border-t border-[var(--admin-border)] py-6">
      <div className="mb-4 flex items-center justify-between gap-4">
        <h2 className="text-base font-semibold text-[var(--admin-heading)]">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

const tomorrow = () => dateInputValue(new Date(Date.now() + 86_400_000));

export default function AdminSalesLead({ id }: { id: number }) {
  const { user, loading: authLoading } = useAuth();
  const manager = useIsManager();
  const utils = trpc.useUtils();
  const enabled = canAccessSales(user?.role);
  const { data, isLoading, error } = trpc.sales.get.useQuery(
    { id },
    { enabled }
  );
  const { data: courses = [] } = trpc.sales.courses.useQuery(undefined, {
    enabled,
  });
  const { data: team = [] } = trpc.sales.team.useQuery(undefined, { enabled });
  const { data: site } = trpc.sales.websiteOptions.useQuery(undefined, {
    enabled,
  });

  const refresh = async () => {
    await Promise.all([
      utils.sales.get.invalidate({ id }),
      utils.sales.list.invalidate(),
      utils.sales.stats.invalidate(),
      utils.sales.dues.invalidate(),
    ]);
  };
  const fail = (e: { message: string }) => toast.error(e.message);
  const done = (message: string) => async () => {
    await refresh();
    toast.success(message);
  };
  const update = trpc.sales.update.useMutation({
    onSuccess: done("Saved"),
    onError: fail,
  });
  const addNote = trpc.sales.addNote.useMutation({
    onSuccess: done("Note added"),
    onError: fail,
  });
  const logCall = trpc.sales.logCall.useMutation({
    onSuccess: done("Call logged"),
    onError: fail,
  });
  const addFollowUp = trpc.sales.addFollowUp.useMutation({
    onSuccess: done("Follow-up scheduled"),
    onError: fail,
  });
  const setFollowUp = trpc.sales.setFollowUpStatus.useMutation({
    onSuccess: refresh,
    onError: fail,
  });
  const transfer = trpc.sales.transfer.useMutation({
    onSuccess: done("Lead transferred"),
    onError: fail,
  });
  const claim = trpc.sales.claim.useMutation({
    onSuccess: done("Lead is yours now"),
    onError: fail,
  });
  const pay = trpc.sales.recordPayment.useMutation({
    onSuccess: done("Payment recorded"),
    onError: fail,
  });
  const cancelEnrollment = trpc.sales.cancelEnrollment.useMutation({
    onSuccess: done("Enrollment cancelled"),
    onError: fail,
  });
  const enroll = trpc.sales.enroll.useMutation({
    onSuccess: async r => {
      await refresh();
      toast.success(
        r.studentId ? `Enrolled. Website student ID ${r.studentId}` : "Enrolled"
      );
    },
    onError: fail,
  });

  const [details, setDetails] = useState({
    name: "",
    phone: "",
    whatsappUsername: "",
    address: "",
    leadSource: "",
    leadType: "IELTS",
    courseId: "",
    mode: "",
    priority: "",
    status: "",
    batchName: "",
    courseFee: "",
  });
  useEffect(() => {
    if (!data) return;
    const l = data.lead;
    setDetails({
      name: l.name ?? "",
      phone: l.rawPhone ?? "",
      whatsappUsername: l.whatsappUsername ?? "",
      address: l.address ?? "",
      leadSource: l.leadSource ?? "",
      leadType: l.leadType,
      courseId: l.courseId ? String(l.courseId) : "",
      mode: l.mode ?? "",
      priority: l.priority ?? "",
      status: l.status,
      batchName: l.batchName ?? "",
      courseFee: l.courseFee ?? "",
    });
    // Reload the form only when the saved lead changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.lead.id, data?.lead.version]);

  const [note, setNote] = useState("");
  const [call, setCall] = useState({
    outcome: "CONNECTED" as (typeof CALL_OUTCOMES)[number],
    note: "",
    nextStatus: "",
    nextFollowupAt: "",
  });
  const [fu, setFu] = useState({
    dueAt: tomorrow(),
    type: "CALLBACK" as (typeof FOLLOW_UP_TYPES)[number],
    note: "",
  });
  const [moveTo, setMoveTo] = useState("");
  const [moveNote, setMoveNote] = useState("");
  const [payment, setPayment] = useState({
    entryType: "PAYMENT" as (typeof PAYMENT_ENTRY_TYPES)[number],
    amount: "",
    method: "BKASH" as (typeof PAYMENT_METHODS)[number],
    referenceNo: "",
    note: "",
  });
  const [en, setEn] = useState({
    courseId: "",
    batchName: "",
    agreedFee: "",
    discount: "0",
    payAmount: "",
    payMethod: "BKASH" as (typeof PAYMENT_METHODS)[number],
    payRef: "",
    dueAt: "",
    siteCourseId: "",
    siteBatchId: "",
  });

  if (authLoading || isLoading)
    return (
      <div className="grid min-h-screen place-items-center">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  if (!enabled || error || !data)
    return (
      <div className="grid min-h-screen place-items-center text-sm">
        {error?.message || "Lead not found."}
      </div>
    );

  const { lead } = data;
  const enrolled = lead.status === "Enrolled";
  const activeEnrollment = data.enrollments.find(e => e.status === "ACTIVE");
  const phone = lead.rawPhone || lead.normalizedPhone;
  const wa = lead.normalizedPhone
    ? `https://wa.me/${lead.normalizedPhone}`
    : null;

  if (!data.canWork)
    return (
      <div className="admin-standard-page mx-auto min-h-screen w-full max-w-[1100px] px-6 py-10 sm:px-10 lg:px-12 lg:py-12">
        <AdminPageHeader
          title={lead.name || "Lead"}
          parent={{ label: "Sales", href: "/admin/sales" }}
        />
        <p className="text-[var(--admin-body)]">This lead has no owner yet.</p>
        <button
          className="admin-primary-button mt-5"
          disabled={claim.isPending}
          onClick={() => claim.mutate({ leadId: id })}
        >
          Claim this lead
        </button>
      </div>
    );

  const save = (event: FormEvent) => {
    event.preventDefault();
    update.mutate({
      id,
      version: lead.version,
      name: details.name,
      phone: details.phone,
      whatsappUsername: details.whatsappUsername,
      address: details.address,
      leadSource: details.leadSource,
      leadType: details.leadType as (typeof LEAD_TYPES)[number],
      courseId: details.courseId ? Number(details.courseId) : null,
      mode: (details.mode || null) as (typeof LEAD_MODES)[number] | null,
      priority: (details.priority || null) as
        (typeof LEAD_PRIORITIES)[number] | null,
      status: details.status === lead.status ? undefined : details.status,
      batchName: details.batchName,
      courseFee: details.courseFee === "" ? null : Number(details.courseFee),
    });
  };

  const money = [
    ["Course fee", lead.courseFee == null ? "—" : taka(lead.courseFee)],
    ["Discount", taka(lead.discount)],
    ["Paid", taka(lead.paid)],
    ["Due", lead.due == null ? "—" : taka(lead.due)],
  ];

  return (
    <div className="admin-standard-page mx-auto min-h-screen w-full max-w-[1100px] px-6 py-10 sm:px-10 lg:px-12 lg:py-12">
      <AdminPageHeader
        title={lead.name || lead.externalLeadId}
        parent={{ label: "Sales", href: "/admin/sales" }}
        action={
          <div className="flex gap-2">
            {wa && (
              <a
                href={wa}
                target="_blank"
                rel="noopener noreferrer"
                className="admin-button admin-button-secondary"
                aria-label="Open WhatsApp"
              >
                <MessageCircle className="h-4 w-4" />
              </a>
            )}
            {phone && (
              <a
                href={`tel:${phone}`}
                className="admin-primary-button"
                aria-label={`Call ${phone}`}
              >
                <Phone className="h-4 w-4" /> {phone}
              </a>
            )}
          </div>
        }
      />
      <SalesTabs />

      <div className="mb-2 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-[var(--admin-body)]">
        <StatusPill status={lead.status} />
        <span>{lead.externalLeadId}</span>
        <span>Owner: {data.ownerName || "Unassigned"}</span>
        <span>{lead.callAttempts} calls</span>
        <span>Next follow-up: {formatWhen(lead.nextFollowupAt)}</span>
        {lead.needsReview && (
          <span className="text-[var(--admin-warning)]">Needs review</span>
        )}
      </div>

      <div className="my-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
        {money.map(([name, value]) => (
          <div key={name}>
            <p className="text-sm text-[var(--admin-body)]">{name}</p>
            <p className="mt-1 text-2xl font-semibold text-[var(--admin-heading)]">
              {value}
            </p>
          </div>
        ))}
      </div>

      <Section title="Log a call">
        <form
          className="grid gap-3 sm:grid-cols-2"
          onSubmit={e => {
            e.preventDefault();
            logCall.mutate({
              leadId: id,
              outcome: call.outcome,
              note: call.note,
              nextStatus: call.nextStatus || undefined,
              nextFollowupAt: call.nextFollowupAt
                ? new Date(call.nextFollowupAt)
                : null,
            });
            setCall({ ...call, note: "", nextStatus: "", nextFollowupAt: "" });
          }}
        >
          <label className={salesLabel}>
            What happened
            <AdminSelect
              className="mt-2"
              value={call.outcome}
              onChange={e =>
                setCall({
                  ...call,
                  outcome: e.target.value as typeof call.outcome,
                })
              }
            >
              {CALL_OUTCOMES.map(o => (
                <option key={o} value={o}>
                  {CALL_LABEL[o]}
                </option>
              ))}
            </AdminSelect>
          </label>
          <label className={salesLabel}>
            Move to status (optional)
            <AdminSelect
              className="mt-2"
              value={call.nextStatus}
              onChange={e => setCall({ ...call, nextStatus: e.target.value })}
            >
              <option value="">Let the outcome decide</option>
              {LEAD_STATUSES.filter(s => s !== "Enrolled").map(s => (
                <option key={s}>{s}</option>
              ))}
            </AdminSelect>
          </label>
          <label className={`${salesLabel} sm:col-span-2`}>
            Note
            <input
              className={salesField}
              value={call.note}
              onChange={e => setCall({ ...call, note: e.target.value })}
              placeholder="What was said"
            />
          </label>
          <label className={salesLabel}>
            Call back on (optional)
            <input
              type="datetime-local"
              className={salesField}
              value={call.nextFollowupAt}
              onChange={e =>
                setCall({ ...call, nextFollowupAt: e.target.value })
              }
            />
          </label>
          <div className="flex items-end">
            <button
              className="admin-primary-button w-full justify-center"
              disabled={logCall.isPending}
            >
              Log call
            </button>
          </div>
        </form>
        {data.calls.length > 0 && (
          <ul className="mt-4 space-y-1 text-sm text-[var(--admin-body)]">
            {data.calls.slice(0, 5).map(c => (
              <li key={c.id}>
                <strong className="font-medium text-[var(--admin-heading)]">
                  {CALL_LABEL[c.outcome]}
                </strong>{" "}
                · {formatWhen(c.attemptedAt)} · {c.userName || "—"}
                {c.note ? ` · ${c.note}` : ""}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Follow-ups">
        <form
          className="grid gap-3 sm:grid-cols-[210px_160px_1fr_auto]"
          onSubmit={e => {
            e.preventDefault();
            addFollowUp.mutate({
              leadId: id,
              dueAt: new Date(fu.dueAt),
              type: fu.type,
              note: fu.note,
            });
            setFu({ ...fu, note: "" });
          }}
        >
          <input
            type="datetime-local"
            required
            className={`${salesField} !mt-0`}
            value={fu.dueAt}
            onChange={e => setFu({ ...fu, dueAt: e.target.value })}
          />
          <AdminSelect
            value={fu.type}
            onChange={e =>
              setFu({ ...fu, type: e.target.value as typeof fu.type })
            }
          >
            {FOLLOW_UP_TYPES.map(t => (
              <option key={t} value={t}>
                {FOLLOW_UP_LABEL[t]}
              </option>
            ))}
          </AdminSelect>
          <input
            className={`${salesField} !mt-0`}
            placeholder="Note (optional)"
            value={fu.note}
            onChange={e => setFu({ ...fu, note: e.target.value })}
          />
          <button className="admin-primary-button justify-center">
            Schedule
          </button>
        </form>
        <ul className="mt-4 divide-y divide-[var(--admin-border)]">
          {data.followUps.map(f => (
            <li
              key={f.id}
              className="flex items-center justify-between gap-3 py-3 text-sm"
            >
              <span
                className={
                  f.status !== "PENDING"
                    ? "text-[var(--admin-body)] line-through"
                    : ""
                }
              >
                <strong className="font-medium">
                  {FOLLOW_UP_LABEL[f.type]}
                </strong>{" "}
                · {formatWhen(f.dueAt)}
                {f.note ? ` · ${f.note}` : ""}
              </span>
              {f.status === "PENDING" && (
                <span className="flex gap-1">
                  <button
                    type="button"
                    aria-label="Mark done"
                    className="admin-icon-button"
                    onClick={() =>
                      setFollowUp.mutate({ id: f.id, status: "COMPLETED" })
                    }
                  >
                    <Check className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Cancel follow-up"
                    className="admin-icon-button"
                    onClick={() =>
                      setFollowUp.mutate({ id: f.id, status: "CANCELLED" })
                    }
                  >
                    <X className="h-4 w-4" />
                  </button>
                </span>
              )}
            </li>
          ))}
          {!data.followUps.length && (
            <li className="py-3 text-sm text-[var(--admin-body)]">None yet.</li>
          )}
        </ul>
      </Section>

      <Section title="Notes">
        <form
          className="flex gap-3"
          onSubmit={e => {
            e.preventDefault();
            addNote.mutate({ leadId: id, body: note });
            setNote("");
          }}
        >
          <input
            className={`${salesField} !mt-0 flex-1`}
            placeholder="Add a note"
            value={note}
            onChange={e => setNote(e.target.value)}
          />
          <button className="admin-primary-button" disabled={!note.trim()}>
            Add
          </button>
        </form>
        <ul className="mt-4 space-y-3 text-sm">
          {data.notes.map(n => (
            <li key={n.id}>
              <p className="whitespace-pre-wrap text-[var(--admin-heading)]">
                {n.body}
              </p>
              <p className="text-xs text-[var(--admin-body)]">
                {n.authorName || "Imported"} · {formatWhen(n.createdAt)}
              </p>
            </li>
          ))}
          {lead.legacyConversationNotes && (
            <li>
              <p className="whitespace-pre-wrap text-[var(--admin-heading)]">
                {lead.legacyConversationNotes}
              </p>
              <p className="text-xs text-[var(--admin-body)]">
                From the old spreadsheet
              </p>
            </li>
          )}
        </ul>
      </Section>

      <Section title="Enrollment">
        {data.enrollments.length > 0 && (
          <ul className="mb-4 divide-y divide-[var(--admin-border)] text-sm">
            {data.enrollments.map(e => (
              <li
                key={e.id}
                className="flex items-center justify-between gap-3 py-3"
              >
                <span
                  className={
                    e.status === "REVERSED"
                      ? "text-[var(--admin-body)] line-through"
                      : ""
                  }
                >
                  <strong className="font-medium">
                    {e.courseName || "Course"}
                  </strong>
                  {e.batchName ? ` · ${e.batchName}` : ""} · {taka(e.agreedFee)}
                  {Number(e.discount) > 0
                    ? ` (discount ${taka(e.discount)})`
                    : ""}{" "}
                  · {formatWhen(e.enrolledAt)}
                  {e.status === "REVERSED" && e.reversalReason
                    ? ` · ${e.reversalReason}`
                    : ""}
                </span>
                {e.status === "ACTIVE" && (
                  <button
                    type="button"
                    className="admin-button admin-button-secondary"
                    onClick={() => {
                      const reason = window.prompt(
                        "Why is this enrollment being cancelled?"
                      );
                      if (reason !== null)
                        cancelEnrollment.mutate({
                          leadId: id,
                          enrollmentId: e.id,
                          reason,
                        });
                    }}
                  >
                    Cancel
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {(!enrolled || manager) && (
          <form
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={ev => {
              ev.preventDefault();
              const course = courses.find(c => c.id === Number(en.courseId));
              enroll.mutate({
                leadId: id,
                courseId: course?.id ?? null,
                courseName: course?.name ?? lead.courseName ?? "",
                batchName: en.batchName,
                agreedFee: Number(en.agreedFee),
                discount: Number(en.discount || 0),
                initialPayment: en.payAmount
                  ? {
                      amount: Number(en.payAmount),
                      method: en.payMethod,
                      referenceNo: en.payRef,
                    }
                  : null,
                dueFollowUpAt: en.dueAt ? new Date(en.dueAt) : null,
                website: en.siteCourseId
                  ? {
                      courseId: Number(en.siteCourseId),
                      batchId: en.siteBatchId ? Number(en.siteBatchId) : null,
                    }
                  : null,
              });
            }}
          >
            <p className="text-sm text-[var(--admin-body)] sm:col-span-2">
              {enrolled
                ? "Enroll in another course"
                : "Turn this lead into a student"}
            </p>
            <label className={salesLabel}>
              Course
              <AdminSelect
                className="mt-2"
                value={en.courseId}
                onChange={e => {
                  const c = courses.find(x => x.id === Number(e.target.value));
                  setEn({
                    ...en,
                    courseId: e.target.value,
                    agreedFee: c
                      ? String(c.offerFee ?? c.defaultFee ?? "")
                      : en.agreedFee,
                  });
                }}
              >
                <option value="">
                  {lead.courseName
                    ? `Keep ${lead.courseName}`
                    : "Choose a course"}
                </option>
                {courses.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </AdminSelect>
            </label>
            <label className={salesLabel}>
              Batch
              <input
                className={salesField}
                value={en.batchName}
                onChange={e => setEn({ ...en, batchName: e.target.value })}
              />
            </label>
            <label className={salesLabel}>
              Fee after discount (BDT)
              <input
                required
                type="number"
                min="0"
                step="0.01"
                className={salesField}
                value={en.agreedFee}
                onChange={e => setEn({ ...en, agreedFee: e.target.value })}
              />
            </label>
            <label className={salesLabel}>
              Discount given (BDT)
              <input
                type="number"
                min="0"
                step="0.01"
                className={salesField}
                value={en.discount}
                onChange={e => setEn({ ...en, discount: e.target.value })}
              />
            </label>
            <label className={salesLabel}>
              First payment (BDT)
              <input
                type="number"
                min="0"
                step="0.01"
                className={salesField}
                value={en.payAmount}
                onChange={e => setEn({ ...en, payAmount: e.target.value })}
              />
            </label>
            <label className={salesLabel}>
              Method
              <AdminSelect
                className="mt-2"
                value={en.payMethod}
                onChange={e =>
                  setEn({
                    ...en,
                    payMethod: e.target.value as typeof en.payMethod,
                  })
                }
              >
                {PAYMENT_METHODS.map(m => (
                  <option key={m} value={m}>
                    {METHOD_LABEL[m]}
                  </option>
                ))}
              </AdminSelect>
            </label>
            <label className={salesLabel}>
              Transaction / reference
              <input
                className={salesField}
                value={en.payRef}
                onChange={e => setEn({ ...en, payRef: e.target.value })}
              />
            </label>
            <label className={salesLabel}>
              Remind me to collect the rest on
              <input
                type="datetime-local"
                className={salesField}
                value={en.dueAt}
                onChange={e => setEn({ ...en, dueAt: e.target.value })}
              />
            </label>
            {site && (
              <>
                <label className={salesLabel}>
                  Also register on the website (optional)
                  <AdminSelect
                    className="mt-2"
                    value={en.siteCourseId}
                    onChange={e =>
                      setEn({
                        ...en,
                        siteCourseId: e.target.value,
                        siteBatchId: "",
                      })
                    }
                  >
                    <option value="">No</option>
                    {site.courses.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </AdminSelect>
                </label>
                {en.siteCourseId && (
                  <label className={salesLabel}>
                    Website batch
                    <AdminSelect
                      className="mt-2"
                      value={en.siteBatchId}
                      onChange={e =>
                        setEn({ ...en, siteBatchId: e.target.value })
                      }
                    >
                      <option value="">No batch yet</option>
                      {site.batches
                        .filter(
                          b =>
                            !b.courseId ||
                            b.courseId === Number(en.siteCourseId)
                        )
                        .map(b => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                    </AdminSelect>
                  </label>
                )}
              </>
            )}
            <div className="sm:col-span-2">
              <button
                className="admin-primary-button"
                disabled={enroll.isPending}
              >
                Enroll student
              </button>
            </div>
          </form>
        )}
      </Section>

      <Section title="Payments">
        {(enrolled || manager) && (
          <form
            className="grid gap-3 sm:grid-cols-4"
            onSubmit={e => {
              e.preventDefault();
              pay.mutate({
                leadId: id,
                entryType: payment.entryType,
                amount: Number(payment.amount),
                method: payment.method,
                referenceNo: payment.referenceNo,
                note: payment.note,
              });
              setPayment({ ...payment, amount: "", referenceNo: "", note: "" });
            }}
          >
            <input
              required
              type="number"
              step="0.01"
              placeholder="Amount (BDT)"
              className={`${salesField} !mt-0`}
              value={payment.amount}
              onChange={e => setPayment({ ...payment, amount: e.target.value })}
            />
            <AdminSelect
              value={payment.method}
              onChange={e =>
                setPayment({
                  ...payment,
                  method: e.target.value as typeof payment.method,
                })
              }
            >
              {PAYMENT_METHODS.map(m => (
                <option key={m} value={m}>
                  {METHOD_LABEL[m]}
                </option>
              ))}
            </AdminSelect>
            <input
              placeholder="Transaction ID"
              className={`${salesField} !mt-0`}
              value={payment.referenceNo}
              onChange={e =>
                setPayment({ ...payment, referenceNo: e.target.value })
              }
            />
            <AdminSelect
              value={payment.entryType}
              onChange={e =>
                setPayment({
                  ...payment,
                  entryType: e.target.value as typeof payment.entryType,
                })
              }
            >
              {PAYMENT_ENTRY_TYPES.filter(k => manager || k === "PAYMENT").map(
                k => (
                  <option key={k} value={k}>
                    {k[0] + k.slice(1).toLowerCase()}
                  </option>
                )
              )}
            </AdminSelect>
            <input
              placeholder="Note (optional)"
              className={`${salesField} !mt-0 sm:col-span-3`}
              value={payment.note}
              onChange={e => setPayment({ ...payment, note: e.target.value })}
            />
            <button
              className="admin-primary-button justify-center"
              disabled={pay.isPending}
            >
              Record
            </button>
          </form>
        )}
        <ul className="mt-4 divide-y divide-[var(--admin-border)] text-sm">
          {data.payments.map(p => (
            <li key={p.id} className="flex justify-between gap-3 py-3">
              <span>
                <strong className="font-medium capitalize">
                  {p.entryType.toLowerCase()}
                </strong>{" "}
                · {METHOD_LABEL[p.method]}
                {p.referenceNo ? ` · ${p.referenceNo}` : ""} ·{" "}
                {formatWhen(p.paidAt)} · {p.recordedByName || "—"}
                {p.note ? ` · ${p.note}` : ""}
              </span>
              <span className="font-medium">
                {p.entryType === "REFUND" ? "−" : ""}
                {taka(p.amount)}
              </span>
            </li>
          ))}
          {Number(lead.openingPaid) > 0 && (
            <li className="flex justify-between gap-3 py-3">
              <span>
                <strong className="font-medium">Opening balance</strong> · paid
                before this system
              </span>
              <span className="font-medium">{taka(lead.openingPaid)}</span>
            </li>
          )}
          {!data.payments.length && !(Number(lead.openingPaid) > 0) && (
            <li className="py-3 text-[var(--admin-body)]">No payments yet.</li>
          )}
        </ul>
        {activeEnrollment && (
          <p className="mt-3 text-xs text-[var(--admin-body)]">
            Payments are tied to the active enrollment. Cancelling it removes
            them from the totals.
          </p>
        )}
      </Section>

      <Section title="Details">
        <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
          <label className={salesLabel}>
            Name
            <input
              className={salesField}
              value={details.name}
              onChange={e => setDetails({ ...details, name: e.target.value })}
            />
          </label>
          <label className={salesLabel}>
            Phone
            <input
              className={salesField}
              value={details.phone}
              onChange={e => setDetails({ ...details, phone: e.target.value })}
            />
          </label>
          <label className={salesLabel}>
            WhatsApp username
            <input
              className={salesField}
              value={details.whatsappUsername}
              onChange={e =>
                setDetails({ ...details, whatsappUsername: e.target.value })
              }
            />
          </label>
          <label className={salesLabel}>
            Status
            <AdminSelect
              className="mt-2"
              value={details.status}
              disabled={enrolled}
              onChange={e => setDetails({ ...details, status: e.target.value })}
            >
              {LEAD_STATUSES.filter(
                s => s !== "Enrolled" || lead.status === "Enrolled"
              ).map(s => (
                <option key={s}>{s}</option>
              ))}
            </AdminSelect>
          </label>
          <label className={salesLabel}>
            Priority
            <AdminSelect
              className="mt-2"
              value={details.priority}
              onChange={e =>
                setDetails({ ...details, priority: e.target.value })
              }
            >
              <option value="">—</option>
              {LEAD_PRIORITIES.map(p => (
                <option key={p}>{p}</option>
              ))}
            </AdminSelect>
          </label>
          <label className={salesLabel}>
            Type
            <AdminSelect
              className="mt-2"
              value={details.leadType}
              onChange={e =>
                setDetails({ ...details, leadType: e.target.value })
              }
            >
              {LEAD_TYPES.map(t => (
                <option key={t}>{t}</option>
              ))}
            </AdminSelect>
          </label>
          <label className={salesLabel}>
            Course
            <AdminSelect
              className="mt-2"
              value={details.courseId}
              disabled={enrolled}
              onChange={e =>
                setDetails({ ...details, courseId: e.target.value })
              }
            >
              <option value="">
                {lead.courseName && !lead.courseId
                  ? lead.courseName
                  : "Not decided"}
              </option>
              {courses.map(c => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </AdminSelect>
          </label>
          <label className={salesLabel}>
            Course fee (BDT)
            <input
              type="number"
              min="0"
              step="0.01"
              disabled={enrolled}
              className={salesField}
              value={details.courseFee}
              onChange={e =>
                setDetails({ ...details, courseFee: e.target.value })
              }
            />
          </label>
          <label className={salesLabel}>
            Mode
            <AdminSelect
              className="mt-2"
              value={details.mode}
              onChange={e => setDetails({ ...details, mode: e.target.value })}
            >
              <option value="">—</option>
              {LEAD_MODES.map(m => (
                <option key={m}>{m}</option>
              ))}
            </AdminSelect>
          </label>
          <label className={salesLabel}>
            Source
            <AdminSelect
              className="mt-2"
              value={details.leadSource}
              onChange={e =>
                setDetails({ ...details, leadSource: e.target.value })
              }
            >
              <option value="">—</option>
              {[
                ...new Set([
                  ...LEAD_SOURCES,
                  ...(lead.leadSource ? [lead.leadSource] : []),
                ]),
              ].map(s => (
                <option key={s}>{s}</option>
              ))}
            </AdminSelect>
          </label>
          <label className={`${salesLabel} sm:col-span-2`}>
            Address
            <input
              className={salesField}
              value={details.address}
              onChange={e =>
                setDetails({ ...details, address: e.target.value })
              }
            />
          </label>
          <div className="sm:col-span-2">
            <button
              className="admin-primary-button"
              disabled={update.isPending}
            >
              Save details
            </button>
          </div>
        </form>
      </Section>

      <Section title="Transfer">
        <div className="grid gap-3 sm:grid-cols-[220px_1fr_auto]">
          <AdminSelect
            value={moveTo}
            onChange={e => setMoveTo(e.target.value)}
            aria-label="New owner"
          >
            <option value="">Choose a person</option>
            {team
              .filter(m => m.id !== lead.assignedToId)
              .map(m => (
                <option key={m.id} value={m.id}>
                  {m.name || m.email}
                </option>
              ))}
          </AdminSelect>
          <input
            className={`${salesField} !mt-0`}
            placeholder="Note (optional)"
            value={moveNote}
            onChange={e => setMoveNote(e.target.value)}
          />
          <button
            type="button"
            className="admin-primary-button justify-center"
            disabled={!moveTo || transfer.isPending}
            onClick={() => {
              if (
                !manager &&
                !window.confirm(
                  "After the transfer this lead leaves your list. Continue?"
                )
              )
                return;
              transfer.mutate({
                leadIds: [id],
                toId: Number(moveTo),
                note: moveNote,
              });
              setMoveTo("");
              setMoveNote("");
            }}
          >
            Transfer
          </button>
        </div>
        {data.transfers.length > 0 && (
          <ul className="mt-4 space-y-1 text-sm text-[var(--admin-body)]">
            {data.transfers.map(t => (
              <li key={t.id}>
                {t.fromName || "Unassigned"} → {t.toName || "—"} ·{" "}
                {formatWhen(t.transferredAt)}
                {t.note ? ` · ${t.note}` : ""}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Activity">
        <ul className="space-y-2 text-sm">
          {data.activity.map(a => (
            <li key={a.id} className="text-[var(--admin-body)]">
              <span className="text-[var(--admin-heading)]">{a.summary}</span> ·{" "}
              {a.actorName || "System"} · {formatWhen(a.occurredAt)}
            </li>
          ))}
          {!data.activity.length && (
            <li className="text-[var(--admin-body)]">Nothing recorded yet.</li>
          )}
        </ul>
      </Section>
    </div>
  );
}
