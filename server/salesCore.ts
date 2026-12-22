/**
 * Shared rules for the sales CRM: money, activity log and follow-up scheduling.
 * Ported from Lead_Management_Sass so numbers match what the sales team already knows.
 */
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { getDb } from "./db";
import {
  crmActivity,
  crmEnrollments,
  crmFollowUps,
  crmLeads,
  crmPayments,
} from "./database/schema";
import {
  normalizeLeadStatus,
  TERMINAL_INACTIVE_STATUSES,
  type LeadStatus,
} from "../shared/crm";

export type Exec = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export async function requireDb(): Promise<Exec> {
  const db = await getDb();
  if (!db)
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Database not available",
    });
  return db;
}

const num = (value: unknown) => Number(value ?? 0);
export const money = (value: number) => value.toFixed(2);

/** 10:00 on the 1st of next month in Dhaka (UTC+6), as a UTC Date. */
export function firstOfNextMonthDhaka(now = new Date()) {
  const dhaka = new Date(now.getTime() + 6 * 3_600_000);
  return new Date(
    Date.UTC(dhaka.getUTCFullYear(), dhaka.getUTCMonth() + 1, 1, 4, 0, 0)
  );
}

/** The Dhaka calendar day containing `now`, as UTC bounds. */
export function dhakaDayBounds(now = new Date()) {
  const dhaka = new Date(now.getTime() + 6 * 3_600_000);
  const start = new Date(
    Date.UTC(dhaka.getUTCFullYear(), dhaka.getUTCMonth(), dhaka.getUTCDate()) -
      6 * 3_600_000
  );
  return { start, end: new Date(start.getTime() + 86_400_000) };
}

export async function nextExternalLeadId(x: Exec) {
  const [row] = await x
    .select({
      last: sql<number>`max(cast(substring_index(${crmLeads.externalLeadId}, '-', -1) as unsigned))`,
    })
    .from(crmLeads);
  return `FL-${String(num(row?.last) + 1).padStart(5, "0")}`;
}

export type ActivityInput = {
  leadId: number;
  actorId: number | null;
  creditedToId: number | null;
  eventType:
    | "LEAD_CREATED"
    | "LEAD_UPDATED"
    | "STATUS_CHANGED"
    | "NOTE_ADDED"
    | "FOLLOWUP_SCHEDULED"
    | "FOLLOWUP_COMPLETED"
    | "CALL_LOGGED"
    | "LEAD_TRANSFERRED"
    | "LEAD_ASSIGNED"
    | "ENROLLED"
    | "ENROLLMENT_REVERSED"
    | "PAYMENT_RECORDED"
    | "LEAD_ARCHIVED"
    | "LEAD_REOPENED";
  summary: string;
  isCreationOnly?: boolean;
  previousStatus?: string | null;
  newStatus?: string | null;
  fieldsChanged?: string[];
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
};

/** One row in the activity log. Work is credited to the owner at the time, not whoever owns the lead later. */
export async function recordActivity(x: Exec, input: ActivityInput) {
  await x.insert(crmActivity).values({
    leadId: input.leadId,
    actorId: input.actorId,
    creditedToId: input.creditedToId,
    eventType: input.eventType,
    isCreationOnly: Boolean(input.isCreationOnly),
    statusChanged: Boolean(
      input.previousStatus &&
      input.newStatus &&
      input.previousStatus !== input.newStatus
    ),
    previousStatus: input.previousStatus ?? null,
    newStatus: input.newStatus ?? null,
    fieldsChangedJson: input.fieldsChanged?.length
      ? JSON.stringify(input.fieldsChanged)
      : null,
    beforeJson: input.before ? JSON.stringify(input.before) : null,
    afterJson: input.after ? JSON.stringify(input.after) : null,
    summary: input.summary.slice(0, 500),
  });
}

/** Keep crm_leads.nextFollowupAt equal to the earliest pending follow-up. */
export async function syncNextFollowup(x: Exec, leadId: number) {
  const [row] = await x
    .select({ next: sql<Date | null>`min(${crmFollowUps.dueAt})` })
    .from(crmFollowUps)
    .where(
      and(eq(crmFollowUps.leadId, leadId), eq(crmFollowUps.status, "PENDING"))
    );
  await x
    .update(crmLeads)
    .set({ nextFollowupAt: row?.next ? new Date(row.next) : null })
    .where(eq(crmLeads.id, leadId));
}

/**
 * Follow-up rules after a lead changes:
 *  - ended leads (enrolled, not interested, wrong, cancelled) keep no pending reminders;
 *  - a chosen date replaces the pending reminder;
 *  - "Plans to Join Next Batch" with no date is reminded on the 1st of next month.
 */
export async function applyFollowUpRule(
  x: Exec,
  params: {
    leadId: number;
    actorId: number;
    ownerId: number | null;
    status: LeadStatus;
    explicitDueAt?: Date | null;
    statusChanged: boolean;
    note?: string | null;
  }
) {
  const now = new Date();
  const ended = (TERMINAL_INACTIVE_STATUSES as readonly string[]).includes(
    params.status
  );
  if (ended) {
    await x
      .update(crmFollowUps)
      .set({
        status: "COMPLETED",
        completedAt: now,
        completedById: params.actorId,
      })
      .where(
        and(
          eq(crmFollowUps.leadId, params.leadId),
          eq(crmFollowUps.status, "PENDING")
        )
      );
    await syncNextFollowup(x, params.leadId);
    return;
  }
  let dueAt = params.explicitDueAt ?? null;
  if (
    !dueAt &&
    params.status === "Plans to Join Next Batch" &&
    params.statusChanged
  ) {
    const [pending] = await x
      .select({ id: crmFollowUps.id })
      .from(crmFollowUps)
      .where(
        and(
          eq(crmFollowUps.leadId, params.leadId),
          eq(crmFollowUps.status, "PENDING")
        )
      )
      .limit(1);
    if (!pending) dueAt = firstOfNextMonthDhaka(now);
  }
  if (!dueAt) return;
  await x
    .update(crmFollowUps)
    .set({ status: "SUPERSEDED" })
    .where(
      and(
        eq(crmFollowUps.leadId, params.leadId),
        eq(crmFollowUps.status, "PENDING")
      )
    );
  await x.insert(crmFollowUps).values({
    leadId: params.leadId,
    scheduledById: params.actorId,
    assignedToId: params.ownerId,
    dueAt,
    type: "CALLBACK",
    note: params.note?.slice(0, 500) ?? null,
  });
  await syncNextFollowup(x, params.leadId);
}

/**
 * Recalculate a lead's fee, discount, paid and due from its enrollments and payments.
 * Cancelled leads carry no money. Payments tied to a reversed enrollment do not count.
 */
export async function recomputeFinancials(x: Exec, leadId: number) {
  const [lead] = await x
    .select()
    .from(crmLeads)
    .where(eq(crmLeads.id, leadId))
    .limit(1);
  if (!lead)
    throw new TRPCError({ code: "NOT_FOUND", message: "Lead not found" });
  const [agg] = await x
    .select({
      active: sql<number>`coalesce(sum(case when ${crmEnrollments.status} = 'ACTIVE' then 1 else 0 end), 0)`,
      priced: sql<number>`coalesce(sum(case when ${crmEnrollments.status} = 'ACTIVE' and ${crmEnrollments.agreedFee} is not null then 1 else 0 end), 0)`,
      fee: sql<string>`coalesce(sum(case when ${crmEnrollments.status} = 'ACTIVE' then ${crmEnrollments.agreedFee} else 0 end), 0)`,
      discount: sql<string>`coalesce(sum(case when ${crmEnrollments.status} = 'ACTIVE' then ${crmEnrollments.discount} else 0 end), 0)`,
      reversed: sql<number>`coalesce(sum(case when ${crmEnrollments.status} = 'REVERSED' then 1 else 0 end), 0)`,
    })
    .from(crmEnrollments)
    .where(eq(crmEnrollments.leadId, leadId));
  const status = normalizeLeadStatus(lead.status);
  const active = num(agg?.active);
  if (
    status === "Cancelled" ||
    (status !== "Enrolled" && active === 0 && num(agg?.reversed) > 0)
  ) {
    await x
      .update(crmLeads)
      .set({ courseFee: null, discount: "0.00", paid: "0.00", due: "0.00" })
      .where(eq(crmLeads.id, leadId));
    return { courseFee: null, discount: 0, paid: 0, due: 0 };
  }
  const priced = active > 0 && num(agg?.priced) > 0;
  const courseFee = priced
    ? num(agg?.fee)
    : lead.courseFee == null
      ? null
      : num(lead.courseFee);
  const discount = priced ? num(agg?.discount) : num(lead.discount);
  const [pay] = await x
    .select({
      net: sql<string>`coalesce(sum(case when ${crmPayments.entryType} = 'REFUND' then -${crmPayments.amount} else ${crmPayments.amount} end), 0)`,
    })
    .from(crmPayments)
    .leftJoin(crmEnrollments, eq(crmEnrollments.id, crmPayments.enrollmentId))
    .where(
      and(
        eq(crmPayments.leadId, leadId),
        sql`(${crmPayments.enrollmentId} is null or ${crmEnrollments.status} = 'ACTIVE')`
      )
    );
  const paid = Number((num(lead.openingPaid) + num(pay?.net)).toFixed(2));
  if (paid < 0)
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "That would make the total paid negative.",
    });
  const due =
    status !== "Enrolled" || courseFee === null
      ? null
      : Math.max(0, Number((courseFee - paid).toFixed(2)));
  await x
    .update(crmLeads)
    .set({
      courseFee: courseFee === null ? null : money(courseFee),
      discount: money(discount),
      paid: money(paid),
      due: due === null ? null : money(due),
    })
    .where(eq(crmLeads.id, leadId));
  return { courseFee, discount, paid, due };
}

export async function latestActiveEnrollmentId(x: Exec, leadId: number) {
  const [row] = await x
    .select({ id: crmEnrollments.id })
    .from(crmEnrollments)
    .where(
      and(
        eq(crmEnrollments.leadId, leadId),
        eq(crmEnrollments.status, "ACTIVE")
      )
    )
    .orderBy(desc(crmEnrollments.id))
    .limit(1);
  return row?.id ?? null;
}

export { inArray };
