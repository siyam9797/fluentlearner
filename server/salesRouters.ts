/**
 * tRPC routes for the sales CRM (sales.*), ported from Lead_Management_Sass.
 * Sales members reach their own leads (and the unassigned pool to claim from);
 * Admin and Super Admin reach every lead.
 */
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  like,
  lt,
  ne,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { canManageAllLeads } from "@shared/roles";
import {
  CALL_OUTCOMES,
  FOLLOW_UP_TYPES,
  LEAD_MODES,
  LEAD_PRIORITIES,
  LEAD_TYPES,
  normalizeLeadStatus,
  PAYMENT_ENTRY_TYPES,
  PAYMENT_METHODS,
  type LeadStatus,
} from "@shared/crm";
import { router, salesProcedure } from "./_core/trpc";
import { generateStudentId } from "./db";
import { executeBulkSend, getBatchDetail, isWhatsAppConfigured, listBatches, listTemplates } from "./salesWhatsapp";
import { normalizePhone } from "./salesPhone";
import {
  applyFollowUpRule,
  dhakaDayBounds,
  latestActiveEnrollmentId,
  money,
  nextExternalLeadId,
  recomputeFinancials,
  recordActivity,
  requireDb,
  syncNextFollowup,
} from "./salesCore";
import {
  appUsers,
  batches,
  courses as websiteCourses,
  crmActivity,
  crmCalls,
  crmCourses,
  crmEnrollments,
  crmFollowUps,
  crmLeadNotes,
  crmLeads,
  crmMessageReads,
  crmMessages,
  crmPayments,
  crmPresence,
  crmTransfers,
  enrollments as websiteEnrollments,
} from "./database/schema";

type Ctx = { user: { id: number; role: string } };
const isManager = (ctx: Ctx) => canManageAllLeads(ctx.user.role);
const bad = (message: string) =>
  new TRPCError({ code: "BAD_REQUEST", message });
const num = (v: unknown) => Number(v ?? 0);

/** The lead if this user may work it; "not found" for both missing and not theirs. */
async function loadLead(ctx: Ctx, id: number, { allowPool = false } = {}) {
  const db = await requireDb();
  const [lead] = await db
    .select()
    .from(crmLeads)
    .where(eq(crmLeads.id, id))
    .limit(1);
  const allowed =
    lead &&
    (isManager(ctx) ||
      lead.assignedToId === ctx.user.id ||
      (allowPool && lead.assignedToId === null));
  if (!allowed)
    throw new TRPCError({ code: "NOT_FOUND", message: "Lead not found" });
  return lead;
}

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform(value => value || null);
const amountSchema = z.number().min(0).max(10_000_000);
const statusSchema = z.string().transform(value => normalizeLeadStatus(value));

async function courseNameFor(courseId: number | null | undefined) {
  if (!courseId) return null;
  const db = await requireDb();
  const [row] = await db
    .select({ name: crmCourses.name })
    .from(crmCourses)
    .where(eq(crmCourses.id, courseId))
    .limit(1);
  return row?.name ?? null;
}

async function assertAssignable(userId: number) {
  const db = await requireDb();
  const [target] = await db
    .select({ id: appUsers.id })
    .from(appUsers)
    .where(
      and(
        eq(appUsers.id, userId),
        inArray(appUsers.role, ["sales", "admin", "super_admin"]),
        eq(appUsers.isActive, true)
      )
    )
    .limit(1);
  if (!target) throw bad("Choose an active sales member");
}

async function phoneOwner(normalized: string, exceptLeadId?: number) {
  const db = await requireDb();
  const [row] = await db
    .select({
      id: crmLeads.id,
      name: crmLeads.name,
      ownerName: appUsers.name,
      ownerId: crmLeads.assignedToId,
    })
    .from(crmLeads)
    .leftJoin(appUsers, eq(appUsers.id, crmLeads.assignedToId))
    .where(
      and(
        eq(crmLeads.normalizedPhone, normalized),
        exceptLeadId ? ne(crmLeads.id, exceptLeadId) : undefined
      )
    )
    .limit(1);
  return row;
}

function duplicateMessage(
  ctx: Ctx,
  row: NonNullable<Awaited<ReturnType<typeof phoneOwner>>>
) {
  return isManager(ctx) || row.ownerId === ctx.user.id
    ? `This number is already a lead (${row.name || "no name"}, owned by ${row.ownerName || "nobody"}).`
    : "This number is already a lead owned by another sales member.";
}

const leadFields = {
  name: optionalText(191),
  whatsappUsername: optionalText(100),
  address: optionalText(500),
  leadSource: optionalText(120),
  leadType: z.enum(LEAD_TYPES).optional(),
  courseId: z.number().int().positive().nullish(),
  mode: z.enum(LEAD_MODES).nullish(),
  priority: z.enum(LEAD_PRIORITIES).nullish(),
  batchName: optionalText(150),
  courseFee: amountSchema.nullish(),
};

export const salesRouter = router({
  // ───────── lookups ─────────
  /** Sales members a lead can be handed to. */
  team: salesProcedure.query(async () => {
    const db = await requireDb();
    return db
      .select({
        id: appUsers.id,
        name: appUsers.name,
        email: appUsers.email,
        role: appUsers.role,
      })
      .from(appUsers)
      .where(
        and(
          inArray(appUsers.role, ["sales", "admin", "super_admin"]),
          eq(appUsers.isActive, true)
        )
      )
      .orderBy(asc(appUsers.name));
  }),

  /** Website courses and open batches, to register an enrolled lead as a website student. */
  websiteOptions: salesProcedure.query(async () => {
    const db = await requireDb();
    const [siteCourses, siteBatches] = await Promise.all([
      db
        .select({ id: websiteCourses.id, name: websiteCourses.name })
        .from(websiteCourses)
        .orderBy(asc(websiteCourses.name)),
      db
        .select({
          id: batches.id,
          name: batches.name,
          courseId: batches.courseId,
        })
        .from(batches)
        .where(eq(batches.isActive, true))
        .orderBy(asc(batches.name)),
    ]);
    return { courses: siteCourses, batches: siteBatches };
  }),

  courses: salesProcedure
    .input(z.object({ all: z.boolean().optional() }).optional())
    .query(async ({ ctx, input }) => {
      const db = await requireDb();
      return db
        .select()
        .from(crmCourses)
        .where(
          input?.all && isManager(ctx)
            ? undefined
            : eq(crmCourses.isActive, true)
        )
        .orderBy(asc(crmCourses.category), asc(crmCourses.name));
    }),

  saveCourse: salesProcedure
    .input(
      z.object({
        id: z.number().int().optional(),
        name: z.string().trim().min(1).max(150),
        code: optionalText(50),
        category: z.string().trim().min(1).max(40).default("IELTS"),
        defaultFee: amountSchema.nullish(),
        offerFee: amountSchema.nullish(),
        duration: optionalText(100),
        totalClasses: optionalText(100),
        classSchedule: optionalText(255),
        modeAvailable: z.enum(["Online", "Offline", "Both"]).default("Both"),
        batchInfo: optionalText(255),
        description: optionalText(4000),
        isActive: z.boolean().default(true),
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (!isManager(ctx))
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Only an Admin can edit courses",
        });
      const db = await requireDb();
      const { id, defaultFee, offerFee, ...rest } = input;
      const values = {
        ...rest,
        defaultFee: defaultFee == null ? null : money(defaultFee),
        offerFee: offerFee == null ? null : money(offerFee),
      };
      if (id)
        await db.update(crmCourses).set(values).where(eq(crmCourses.id, id));
      else await db.insert(crmCourses).values(values);
      return { ok: true };
    }),

  // ───────── dashboard numbers ─────────
  stats: salesProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    const mine = (col: any) =>
      isManager(ctx) ? undefined : eq(col, ctx.user.id);
    const day = dhakaDayBounds();
    const monthStart = new Date(
      Date.UTC(
        new Date(Date.now() + 6 * 3_600_000).getUTCFullYear(),
        new Date(Date.now() + 6 * 3_600_000).getUTCMonth(),
        1
      ) -
        6 * 3_600_000
    );
    const byStatus = await db
      .select({ status: crmLeads.status, n: count() })
      .from(crmLeads)
      .where(and(eq(crmLeads.isArchived, false), mine(crmLeads.assignedToId)))
      .groupBy(crmLeads.status);
    const pendingFollowUps = and(
      eq(crmFollowUps.status, "PENDING"),
      mine(crmFollowUps.assignedToId)
    );
    const [due] = await db
      .select({ n: count() })
      .from(crmFollowUps)
      .where(and(pendingFollowUps, lt(crmFollowUps.dueAt, day.end)));
    const [overdue] = await db
      .select({ n: count() })
      .from(crmFollowUps)
      .where(and(pendingFollowUps, lt(crmFollowUps.dueAt, new Date())));
    const [calls] = await db
      .select({ n: count() })
      .from(crmCalls)
      .where(
        and(gte(crmCalls.attemptedAt, day.start), mine(crmCalls.ownerIdAtTime))
      );
    const [enrolled] = await db
      .select({ n: count() })
      .from(crmEnrollments)
      .where(
        and(
          eq(crmEnrollments.status, "ACTIVE"),
          gte(crmEnrollments.enrolledAt, monthStart),
          mine(crmEnrollments.creditedToId)
        )
      );
    const netPaid = sql<string>`coalesce(sum(case when ${crmPayments.entryType} = 'REFUND' then -${crmPayments.amount} else ${crmPayments.amount} end), 0)`;
    const [collected] = await db
      .select({ total: netPaid })
      .from(crmPayments)
      .where(
        and(gte(crmPayments.paidAt, monthStart), mine(crmPayments.creditedToId))
      );
    const [owed] = await db
      .select({ total: sql<string>`coalesce(sum(${crmLeads.due}), 0)` })
      .from(crmLeads)
      .where(
        and(
          eq(crmLeads.status, "Enrolled"),
          eq(crmLeads.isArchived, false),
          mine(crmLeads.assignedToId)
        )
      );
    const [unseen] = await db
      .select({ n: count() })
      .from(crmTransfers)
      .where(
        and(
          eq(crmTransfers.toId, ctx.user.id),
          isNull(crmTransfers.seenByRecipientAt)
        )
      );
    return {
      byStatus: Object.fromEntries(
        byStatus.map(r => [r.status, num(r.n)])
      ) as Record<string, number>,
      followUpsDueToday: num(due?.n),
      followUpsOverdue: num(overdue?.n),
      callsToday: num(calls?.n),
      enrolledThisMonth: num(enrolled?.n),
      collectedThisMonth: num(collected?.total),
      totalDue: num(owed?.total),
      unseenTransfers: num(unseen?.n),
    };
  }),

  /** Admin: one row per sales member for today and this month. */
  teamPerformance: salesProcedure.query(async ({ ctx }) => {
    if (!isManager(ctx))
      throw new TRPCError({ code: "FORBIDDEN", message: "Admin only" });
    const db = await requireDb();
    const day = dhakaDayBounds();
    const dhakaNow = new Date(Date.now() + 6 * 3_600_000);
    const monthStart = new Date(
      Date.UTC(dhakaNow.getUTCFullYear(), dhakaNow.getUTCMonth(), 1) -
        6 * 3_600_000
    );
    const members = await db
      .select({ id: appUsers.id, name: appUsers.name, email: appUsers.email })
      .from(appUsers)
      .where(
        and(
          inArray(appUsers.role, ["sales", "admin", "super_admin"]),
          eq(appUsers.isActive, true)
        )
      );
    const [leads, callsToday, enrolled, collected, overdue] = await Promise.all(
      [
        db
          .select({ id: crmLeads.assignedToId, n: count() })
          .from(crmLeads)
          .where(
            and(
              eq(crmLeads.isArchived, false),
              sql`${crmLeads.assignedToId} is not null`
            )
          )
          .groupBy(crmLeads.assignedToId),
        db
          .select({ id: crmCalls.ownerIdAtTime, n: count() })
          .from(crmCalls)
          .where(gte(crmCalls.attemptedAt, day.start))
          .groupBy(crmCalls.ownerIdAtTime),
        db
          .select({ id: crmEnrollments.creditedToId, n: count() })
          .from(crmEnrollments)
          .where(
            and(
              eq(crmEnrollments.status, "ACTIVE"),
              gte(crmEnrollments.enrolledAt, monthStart)
            )
          )
          .groupBy(crmEnrollments.creditedToId),
        db
          .select({
            id: crmPayments.creditedToId,
            total: sql<string>`coalesce(sum(case when ${crmPayments.entryType} = 'REFUND' then -${crmPayments.amount} else ${crmPayments.amount} end), 0)`,
          })
          .from(crmPayments)
          .where(gte(crmPayments.paidAt, monthStart))
          .groupBy(crmPayments.creditedToId),
        db
          .select({ id: crmFollowUps.assignedToId, n: count() })
          .from(crmFollowUps)
          .where(
            and(
              eq(crmFollowUps.status, "PENDING"),
              lt(crmFollowUps.dueAt, new Date())
            )
          )
          .groupBy(crmFollowUps.assignedToId),
      ]
    );
    const pick = (
      rows: Array<{ id: number | null; n?: unknown; total?: unknown }>,
      id: number,
      key: "n" | "total" = "n"
    ) => num(rows.find(r => r.id === id)?.[key]);
    return members.map(m => ({
      ...m,
      leads: pick(leads, m.id),
      callsToday: pick(callsToday, m.id),
      enrolledThisMonth: pick(enrolled, m.id),
      collectedThisMonth: pick(collected, m.id, "total"),
      overdueFollowUps: pick(overdue, m.id),
    }));
  }),

  // ───────── leads ─────────
  list: salesProcedure
    .input(
      z.object({
        status: z.string().optional(),
        leadType: z.string().optional(),
        source: z.string().optional(),
        search: z.string().trim().max(100).optional(),
        /** Admin: one owner's leads (0 = unassigned). */
        ownerId: z.number().int().optional(),
        /** Sales: the unassigned pool they can claim from. */
        pool: z.boolean().optional(),
        followUp: z.enum(["today", "overdue"]).optional(),
        archived: z.boolean().default(false),
        needsReview: z.boolean().optional(),
        page: z.number().int().min(1).default(1),
      })
    )
    .query(async ({ ctx, input }) => {
      const db = await requireDb();
      const pageSize = 30;
      const where: SQL[] = [eq(crmLeads.isArchived, input.archived)];
      if (input.pool) where.push(isNull(crmLeads.assignedToId));
      else if (!isManager(ctx))
        where.push(eq(crmLeads.assignedToId, ctx.user.id));
      else if (input.ownerId === 0) where.push(isNull(crmLeads.assignedToId));
      else if (input.ownerId)
        where.push(eq(crmLeads.assignedToId, input.ownerId));
      if (input.status) where.push(eq(crmLeads.status, input.status));
      if (input.leadType) where.push(eq(crmLeads.leadType, input.leadType));
      if (input.source) where.push(eq(crmLeads.leadSource, input.source));
      if (input.needsReview) where.push(eq(crmLeads.needsReview, true));
      if (input.search) {
        const digits = input.search.replace(/\D/g, "");
        const term = `%${input.search.replace(/[%_]/g, "")}%`;
        where.push(
          or(
            like(crmLeads.name, term),
            like(crmLeads.externalLeadId, term),
            like(crmLeads.whatsappUsername, term),
            digits.length >= 4
              ? like(crmLeads.normalizedPhone, `%${digits}%`)
              : undefined
          )!
        );
      }
      if (input.followUp === "overdue")
        where.push(lt(crmLeads.nextFollowupAt, new Date()));
      if (input.followUp === "today")
        where.push(lt(crmLeads.nextFollowupAt, dhakaDayBounds().end));
      const filter = and(...where);
      const rows = await db
        .select({ lead: crmLeads, ownerName: appUsers.name })
        .from(crmLeads)
        .leftJoin(appUsers, eq(appUsers.id, crmLeads.assignedToId))
        .where(filter)
        .orderBy(
          sql`${crmLeads.nextFollowupAt} is null`,
          asc(crmLeads.nextFollowupAt),
          desc(crmLeads.updatedAt)
        )
        .limit(pageSize)
        .offset((input.page - 1) * pageSize);
      const [total] = await db
        .select({ n: count() })
        .from(crmLeads)
        .where(filter);
      return {
        total: num(total?.n),
        pageSize,
        rows: rows.map(r => ({
          ...r.lead,
          ownerName: r.ownerName,
          // Hide contact details of pool leads until claimed? No: claiming needs to see who it is.
        })),
      };
    }),

  create: salesProcedure
    .input(
      z.object({
        ...leadFields,
        phone: optionalText(64),
        status: statusSchema.optional(),
        openingPaid: amountSchema.optional(),
        note: optionalText(4000),
        nextFollowupAt: z.date().nullish(),
        whatsappOptIn: z.boolean().optional(),
        /** Admin: who owns the new lead (default: the creator). */
        assignedToId: z.number().int().nullish(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      if (!input.phone && !input.whatsappUsername)
        throw bad("Enter a phone number or a WhatsApp username");
      const normalized = input.phone ? normalizePhone(input.phone) : null;
      if (input.phone && !normalized)
        throw bad("That does not look like a valid phone number");
      if (normalized) {
        const existing = await phoneOwner(normalized);
        if (existing)
          throw new TRPCError({
            code: "CONFLICT",
            message: duplicateMessage(ctx, existing),
          });
      }
      const waName = input.whatsappUsername?.toLowerCase() ?? null;
      const ownerId =
        isManager(ctx) && input.assignedToId ? input.assignedToId : ctx.user.id;
      if (ownerId !== ctx.user.id) await assertAssignable(ownerId);
      const status = (input.status ?? "New Lead") as LeadStatus;
      if (status === "Enrolled")
        throw bad('Use "Enroll" to make a lead a student.');
      const courseName = await courseNameFor(input.courseId);
      const id = await db.transaction(async tx => {
        const x = tx as unknown as typeof db;
        const [result] = await x.insert(crmLeads).values({
          externalLeadId: await nextExternalLeadId(x),
          createdById: ctx.user.id,
          assignedToId: ownerId,
          name: input.name,
          rawPhone: input.phone,
          normalizedPhone: normalized,
          whatsappUsername: waName,
          whatsappOptIn: input.whatsappOptIn ?? true,
          address: input.address,
          leadSource: input.leadSource,
          courseId: input.courseId ?? null,
          courseName,
          leadType: input.leadType ?? "IELTS",
          mode: input.mode ?? null,
          status,
          priority: input.priority ?? null,
          batchName: input.batchName,
          courseFee: input.courseFee == null ? null : money(input.courseFee),
          openingPaid: money(input.openingPaid ?? 0),
          paid: money(input.openingPaid ?? 0),
          lastMeaningfulUpdatedAt: new Date(),
        });
        const leadId = Number((result as { insertId: number }).insertId);
        if (input.note)
          await x
            .insert(crmLeadNotes)
            .values({
              leadId,
              authorId: ctx.user.id,
              ownerIdAtTime: ownerId,
              body: input.note,
            });
        await recordActivity(x, {
          leadId,
          actorId: ctx.user.id,
          creditedToId: ownerId,
          eventType: "LEAD_CREATED",
          isCreationOnly: true,
          summary: `Lead created${input.leadSource ? ` from ${input.leadSource}` : ""}`,
        });
        await applyFollowUpRule(x, {
          leadId,
          actorId: ctx.user.id,
          ownerId,
          status,
          explicitDueAt: input.nextFollowupAt ?? null,
          statusChanged: true,
        });
        return leadId;
      });
      return { id };
    }),

  get: salesProcedure
    .input(z.object({ id: z.number().int() }))
    .query(async ({ ctx, input }) => {
      const db = await requireDb();
      const lead = await loadLead(ctx, input.id, { allowPool: true });
      const inPoolOnly = lead.assignedToId === null && !isManager(ctx);
      const [
        notes,
        calls,
        followUps,
        transfers,
        enrollments,
        payments,
        activity,
      ] = await Promise.all([
        db
          .select({ n: crmLeadNotes, author: appUsers.name })
          .from(crmLeadNotes)
          .leftJoin(appUsers, eq(appUsers.id, crmLeadNotes.authorId))
          .where(eq(crmLeadNotes.leadId, lead.id))
          .orderBy(desc(crmLeadNotes.createdAt)),
        db
          .select({ c: crmCalls, user: appUsers.name })
          .from(crmCalls)
          .leftJoin(appUsers, eq(appUsers.id, crmCalls.actorId))
          .where(eq(crmCalls.leadId, lead.id))
          .orderBy(desc(crmCalls.attemptedAt)),
        db
          .select()
          .from(crmFollowUps)
          .where(eq(crmFollowUps.leadId, lead.id))
          .orderBy(asc(crmFollowUps.status), asc(crmFollowUps.dueAt)),
        db
          .select()
          .from(crmTransfers)
          .where(eq(crmTransfers.leadId, lead.id))
          .orderBy(desc(crmTransfers.transferredAt)),
        db
          .select()
          .from(crmEnrollments)
          .where(eq(crmEnrollments.leadId, lead.id))
          .orderBy(desc(crmEnrollments.id)),
        db
          .select({ p: crmPayments, by: appUsers.name })
          .from(crmPayments)
          .leftJoin(appUsers, eq(appUsers.id, crmPayments.recordedById))
          .where(eq(crmPayments.leadId, lead.id))
          .orderBy(desc(crmPayments.paidAt)),
        db
          .select({ a: crmActivity, actor: appUsers.name })
          .from(crmActivity)
          .leftJoin(appUsers, eq(appUsers.id, crmActivity.actorId))
          .where(eq(crmActivity.leadId, lead.id))
          .orderBy(desc(crmActivity.occurredAt))
          .limit(100),
      ]);
      const ids = [
        ...new Set(
          [
            lead.assignedToId,
            ...transfers.flatMap(t => [t.fromId, t.toId]),
          ].filter((v): v is number => !!v)
        ),
      ];
      const people = ids.length
        ? await db
            .select({ id: appUsers.id, name: appUsers.name })
            .from(appUsers)
            .where(inArray(appUsers.id, ids))
        : [];
      const nameOf = new Map(people.map(p => [p.id, p.name]));
      void inPoolOnly;
      return {
        lead,
        ownerName: lead.assignedToId
          ? (nameOf.get(lead.assignedToId) ?? null)
          : null,
        notes: notes.map(r => ({ ...r.n, authorName: r.author })),
        calls: calls.map(r => ({ ...r.c, userName: r.user })),
        followUps,
        transfers: transfers.map(t => ({
          ...t,
          fromName: t.fromId ? (nameOf.get(t.fromId) ?? null) : null,
          toName: nameOf.get(t.toId) ?? null,
        })),
        enrollments,
        payments: payments.map(r => ({ ...r.p, recordedByName: r.by })),
        activity: activity.map(r => ({ ...r.a, actorName: r.actor })),
        canWork: !inPoolOnly,
      };
    }),

  update: salesProcedure
    .input(
      z.object({
        id: z.number().int(),
        /** The version the editor loaded: refuse the save if someone else changed the lead since. */
        version: z.number().int(),
        ...leadFields,
        name: optionalText(191).optional(),
        whatsappUsername: optionalText(100).optional(),
        address: optionalText(500).optional(),
        leadSource: optionalText(120).optional(),
        batchName: optionalText(150).optional(),
        phone: optionalText(64).optional(),
        status: statusSchema.optional(),
        nextFollowupAt: z.date().nullish(),
        whatsappOptIn: z.boolean().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const lead = await loadLead(ctx, input.id);
      if (lead.version !== input.version)
        throw new TRPCError({
          code: "CONFLICT",
          message: "Someone else changed this lead. Reload it and try again.",
        });
      const prevStatus = normalizeLeadStatus(lead.status);
      if (input.status && input.status !== prevStatus) {
        if (input.status === "Enrolled")
          throw bad('Use "Enroll" to make a lead a student.');
        if (prevStatus === "Enrolled" && input.status !== "Cancelled")
          throw bad("An enrolled student can only be cancelled.");
        if (prevStatus === "Enrolled")
          throw bad('Use "Cancel enrollment" so the payments stay in order.');
      }
      const set: Record<string, unknown> = {};
      const changed: string[] = [];
      const before: Record<string, unknown> = {};
      const after: Record<string, unknown> = {};
      const put = (key: keyof typeof lead, value: unknown) => {
        const old = lead[key];
        if ((old ?? null) === (value ?? null)) return;
        set[key] = value;
        changed.push(String(key));
        before[String(key)] = old;
        after[String(key)] = value;
      };
      if (input.name !== undefined) put("name", input.name);
      if (input.address !== undefined) put("address", input.address);
      if (input.leadSource !== undefined) put("leadSource", input.leadSource);
      if (input.leadType) put("leadType", input.leadType);
      if (input.mode !== undefined) put("mode", input.mode ?? null);
      if (input.priority !== undefined) put("priority", input.priority ?? null);
      if (input.batchName !== undefined) put("batchName", input.batchName);
      if (input.whatsappOptIn !== undefined)
        put("whatsappOptIn", input.whatsappOptIn);
      if (input.whatsappUsername !== undefined)
        put("whatsappUsername", input.whatsappUsername?.toLowerCase() ?? null);
      if (input.courseFee !== undefined && prevStatus !== "Enrolled")
        put(
          "courseFee",
          input.courseFee == null ? null : money(input.courseFee)
        );
      if (input.courseId !== undefined && prevStatus !== "Enrolled") {
        put("courseId", input.courseId ?? null);
        put("courseName", await courseNameFor(input.courseId));
      }
      if (input.phone !== undefined) {
        const normalized = input.phone ? normalizePhone(input.phone) : null;
        if (input.phone && !normalized)
          throw bad("That does not look like a valid phone number");
        if (normalized) {
          const clash = await phoneOwner(normalized, lead.id);
          if (clash)
            throw new TRPCError({
              code: "CONFLICT",
              message: duplicateMessage(ctx, clash),
            });
        }
        put("rawPhone", input.phone);
        put("normalizedPhone", normalized);
      }
      const nextStatus = input.status ?? prevStatus;
      const statusChanged = nextStatus !== prevStatus;
      if (statusChanged) {
        set.status = nextStatus;
        changed.push("status");
        before.status = prevStatus;
        after.status = nextStatus;
      }
      if (input.nextFollowupAt) changed.push("nextFollowupAt");
      if (!changed.length) return { version: lead.version };
      await db.transaction(async tx => {
        const x = tx as unknown as typeof db;
        const updated = await x
          .update(crmLeads)
          .set({
            ...set,
            version: lead.version + 1,
            lastMeaningfulUpdatedAt: new Date(),
          })
          .where(
            and(eq(crmLeads.id, lead.id), eq(crmLeads.version, lead.version))
          );
        if (!(updated as any)[0]?.affectedRows)
          throw new TRPCError({
            code: "CONFLICT",
            message: "Someone else changed this lead. Reload it and try again.",
          });
        await applyFollowUpRule(x, {
          leadId: lead.id,
          actorId: ctx.user.id,
          ownerId: lead.assignedToId,
          status: nextStatus,
          explicitDueAt: input.nextFollowupAt ?? null,
          statusChanged,
        });
        if (statusChanged && nextStatus === "Cancelled")
          await recomputeFinancials(x, lead.id);
        await recordActivity(x, {
          leadId: lead.id,
          actorId: ctx.user.id,
          creditedToId: lead.assignedToId ?? ctx.user.id,
          eventType: statusChanged ? "STATUS_CHANGED" : "LEAD_UPDATED",
          summary: statusChanged
            ? `Status: ${prevStatus} → ${nextStatus}`
            : `Updated ${changed.join(", ")}`,
          previousStatus: statusChanged ? prevStatus : null,
          newStatus: statusChanged ? nextStatus : null,
          fieldsChanged: changed,
          before,
          after,
        });
      });
      return { version: lead.version + 1 };
    }),

  addNote: salesProcedure
    .input(
      z.object({
        leadId: z.number().int(),
        body: z.string().trim().min(1, "Write a note").max(4000),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const lead = await loadLead(ctx, input.leadId);
      await db
        .insert(crmLeadNotes)
        .values({
          leadId: lead.id,
          authorId: ctx.user.id,
          ownerIdAtTime: lead.assignedToId,
          body: input.body,
        });
      await recordActivity(db, {
        leadId: lead.id,
        actorId: ctx.user.id,
        creditedToId: lead.assignedToId ?? ctx.user.id,
        eventType: "NOTE_ADDED",
        summary: "Note added",
      });
      return { ok: true };
    }),

  /** Log one call. The outcome moves the lead's status the way the old CRM did. */
  logCall: salesProcedure
    .input(
      z.object({
        leadId: z.number().int(),
        outcome: z.enum(CALL_OUTCOMES),
        durationSeconds: z.number().int().min(0).max(86_400).nullish(),
        note: optionalText(500),
        nextStatus: statusSchema.optional(),
        priority: z.enum(LEAD_PRIORITIES).nullish(),
        nextFollowupAt: z.date().nullish(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const lead = await loadLead(ctx, input.leadId);
      const prevStatus = normalizeLeadStatus(lead.status);
      let nextStatus: LeadStatus = prevStatus;
      let reverseEnrollment = false;
      if (prevStatus === "Enrolled") {
        if (input.nextStatus && input.nextStatus !== "Enrolled") {
          if (input.nextStatus !== "Cancelled")
            throw bad(
              "An enrolled student can only stay Enrolled or be Cancelled."
            );
          nextStatus = "Cancelled";
          reverseEnrollment = true;
        }
      } else if (input.nextStatus && input.nextStatus !== "Enrolled") {
        nextStatus = input.nextStatus;
      } else {
        switch (input.outcome) {
          case "CONNECTED":
            if (
              ["New Lead", "No Answer", "Busy – Callback Requested"].includes(
                prevStatus
              )
            )
              nextStatus = "Connected";
            break;
          case "NO_ANSWER":
          case "SWITCHED_OFF":
          case "VOICEMAIL":
          case "CALLBACK_REQUESTED":
            nextStatus = "No Answer";
            break;
          case "BUSY":
            nextStatus = "Busy – Callback Requested";
            break;
          case "WRONG_NUMBER":
            nextStatus = "Cancelled";
            break;
        }
      }
      if (input.nextStatus === "Enrolled" && prevStatus !== "Enrolled")
        throw bad('Use "Enroll" to make a lead a student.');
      const statusChanged = nextStatus !== prevStatus;
      const priority =
        input.priority !== undefined ? input.priority : lead.priority;
      const attempts = lead.callAttempts + 1;
      const owner = lead.assignedToId ?? ctx.user.id;
      await db.transaction(async tx => {
        const x = tx as unknown as typeof db;
        await x.insert(crmCalls).values({
          leadId: lead.id,
          actorId: ctx.user.id,
          ownerIdAtTime: owner,
          outcome: input.outcome,
          durationSeconds: input.durationSeconds ?? null,
          note: input.note,
        });
        if (input.note)
          await x
            .insert(crmLeadNotes)
            .values({
              leadId: lead.id,
              authorId: ctx.user.id,
              ownerIdAtTime: owner,
              body: input.note,
            });
        await x
          .update(crmLeads)
          .set({
            callAttempts: attempts,
            status: nextStatus,
            priority,
            version: lead.version + 1,
            lastMeaningfulUpdatedAt: new Date(),
          })
          .where(eq(crmLeads.id, lead.id));
        if (reverseEnrollment) {
          const active = await latestActiveEnrollmentId(x, lead.id);
          if (active)
            await x
              .update(crmPayments)
              .set({ enrollmentId: active })
              .where(
                and(
                  eq(crmPayments.leadId, lead.id),
                  isNull(crmPayments.enrollmentId)
                )
              );
          await x
            .update(crmEnrollments)
            .set({
              status: "REVERSED",
              reversedAt: new Date(),
              reversedById: ctx.user.id,
              reversalReason: `Status changed from Enrolled to ${nextStatus} via call log`,
            })
            .where(
              and(
                eq(crmEnrollments.leadId, lead.id),
                eq(crmEnrollments.status, "ACTIVE")
              )
            );
        }
        await applyFollowUpRule(x, {
          leadId: lead.id,
          actorId: ctx.user.id,
          ownerId: lead.assignedToId,
          status: nextStatus,
          explicitDueAt: input.nextFollowupAt ?? null,
          statusChanged,
          note: input.note,
        });
        if (reverseEnrollment || nextStatus === "Cancelled")
          await recomputeFinancials(x, lead.id);
        await recordActivity(x, {
          leadId: lead.id,
          actorId: ctx.user.id,
          creditedToId: owner,
          eventType: "CALL_LOGGED",
          summary: `Call #${attempts} logged (${input.outcome})${statusChanged ? ` • Status: ${prevStatus} → ${nextStatus}` : ""}`,
          previousStatus: statusChanged ? prevStatus : null,
          newStatus: statusChanged ? nextStatus : null,
          fieldsChanged: ["callAttempts", ...(statusChanged ? ["status"] : [])],
        });
      });
      return { ok: true };
    }),

  addFollowUp: salesProcedure
    .input(
      z.object({
        leadId: z.number().int(),
        dueAt: z.date(),
        type: z.enum(FOLLOW_UP_TYPES).default("CALLBACK"),
        note: optionalText(500),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const lead = await loadLead(ctx, input.leadId);
      await db
        .insert(crmFollowUps)
        .values({
          leadId: lead.id,
          scheduledById: ctx.user.id,
          assignedToId: lead.assignedToId,
          dueAt: input.dueAt,
          type: input.type,
          note: input.note,
        });
      await syncNextFollowup(db, lead.id);
      await recordActivity(db, {
        leadId: lead.id,
        actorId: ctx.user.id,
        creditedToId: lead.assignedToId ?? ctx.user.id,
        eventType: "FOLLOWUP_SCHEDULED",
        summary: `${input.type.replace("_", " ").toLowerCase()} scheduled`,
      });
      return { ok: true };
    }),

  setFollowUpStatus: salesProcedure
    .input(
      z.object({
        id: z.number().int(),
        status: z.enum(["COMPLETED", "CANCELLED"]),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const [followUp] = await db
        .select()
        .from(crmFollowUps)
        .where(eq(crmFollowUps.id, input.id))
        .limit(1);
      if (!followUp) throw new TRPCError({ code: "NOT_FOUND" });
      const lead = await loadLead(ctx, followUp.leadId);
      await db
        .update(crmFollowUps)
        .set({
          status: input.status,
          completedAt: new Date(),
          completedById: ctx.user.id,
        })
        .where(eq(crmFollowUps.id, input.id));
      await syncNextFollowup(db, followUp.leadId);
      if (input.status === "COMPLETED")
        await recordActivity(db, {
          leadId: lead.id,
          actorId: ctx.user.id,
          creditedToId: lead.assignedToId ?? ctx.user.id,
          eventType: "FOLLOWUP_COMPLETED",
          summary: "Follow-up completed",
        });
      return { ok: true };
    }),

  /** Every pending follow-up, soonest first. */
  followUps: salesProcedure
    .input(
      z.object({
        when: z.enum(["overdue", "today", "upcoming", "all"]).default("all"),
        ownerId: z.number().int().optional(),
      })
    )
    .query(async ({ ctx, input }) => {
      const db = await requireDb();
      const day = dhakaDayBounds();
      const where: SQL[] = [
        eq(crmFollowUps.status, "PENDING"),
        eq(crmLeads.isArchived, false),
      ];
      if (!isManager(ctx))
        where.push(eq(crmFollowUps.assignedToId, ctx.user.id));
      else if (input.ownerId)
        where.push(eq(crmFollowUps.assignedToId, input.ownerId));
      if (input.when === "overdue")
        where.push(lt(crmFollowUps.dueAt, new Date()));
      if (input.when === "today")
        where.push(
          and(
            gte(crmFollowUps.dueAt, day.start),
            lt(crmFollowUps.dueAt, day.end)
          )!
        );
      if (input.when === "upcoming")
        where.push(gte(crmFollowUps.dueAt, day.end));
      const rows = await db
        .select({
          f: crmFollowUps,
          leadName: crmLeads.name,
          phone: crmLeads.rawPhone,
          status: crmLeads.status,
          leadId: crmLeads.id,
          ownerName: appUsers.name,
        })
        .from(crmFollowUps)
        .innerJoin(crmLeads, eq(crmLeads.id, crmFollowUps.leadId))
        .leftJoin(appUsers, eq(appUsers.id, crmFollowUps.assignedToId))
        .where(and(...where))
        .orderBy(asc(crmFollowUps.dueAt))
        .limit(300);
      return rows.map(r => ({
        ...r.f,
        leadName: r.leadName,
        phone: r.phone,
        leadStatus: r.status,
        ownerName: r.ownerName,
      }));
    }),

  // ───────── ownership ─────────
  transfer: salesProcedure
    .input(
      z.object({
        leadIds: z.array(z.number().int()).min(1).max(500),
        toId: z.number().int(),
        note: optionalText(500),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      await assertAssignable(input.toId);
      let moved = 0;
      await db.transaction(async tx => {
        const x = tx as unknown as typeof db;
        for (const leadId of input.leadIds) {
          const lead = await loadLead(ctx, leadId, { allowPool: true });
          if (lead.assignedToId === input.toId) continue;
          await x
            .insert(crmTransfers)
            .values({
              leadId,
              fromId: lead.assignedToId,
              toId: input.toId,
              actorId: ctx.user.id,
              note: input.note,
            });
          await x
            .update(crmLeads)
            .set({ assignedToId: input.toId, version: lead.version + 1 })
            .where(eq(crmLeads.id, leadId));
          await x
            .update(crmFollowUps)
            .set({ assignedToId: input.toId })
            .where(
              and(
                eq(crmFollowUps.leadId, leadId),
                eq(crmFollowUps.status, "PENDING")
              )
            );
          await recordActivity(x, {
            leadId,
            actorId: ctx.user.id,
            creditedToId: lead.assignedToId ?? ctx.user.id,
            eventType: "LEAD_TRANSFERRED",
            summary: "Lead transferred",
          });
          moved++;
        }
      });
      return { moved };
    }),

  /** Take an unassigned lead from the pool. */
  claim: salesProcedure
    .input(z.object({ leadId: z.number().int() }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const lead = await loadLead(ctx, input.leadId, { allowPool: true });
      if (lead.assignedToId) throw bad("Someone already owns this lead");
      const res = await db
        .update(crmLeads)
        .set({ assignedToId: ctx.user.id, version: lead.version + 1 })
        .where(and(eq(crmLeads.id, lead.id), isNull(crmLeads.assignedToId)));
      if (!(res as any)[0]?.affectedRows)
        throw bad("Someone else claimed it first");
      await recordActivity(db, {
        leadId: lead.id,
        actorId: ctx.user.id,
        creditedToId: ctx.user.id,
        eventType: "LEAD_ASSIGNED",
        summary: "Lead claimed",
      });
      return { ok: true };
    }),

  /** Transfers sent to me that I haven't seen yet (shown as a notice on login). */
  unseenTransfers: salesProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    const rows = await db
      .select({
        t: crmTransfers,
        leadName: crmLeads.name,
        phone: crmLeads.rawPhone,
        fromName: appUsers.name,
      })
      .from(crmTransfers)
      .innerJoin(crmLeads, eq(crmLeads.id, crmTransfers.leadId))
      .leftJoin(appUsers, eq(appUsers.id, crmTransfers.actorId))
      .where(
        and(
          eq(crmTransfers.toId, ctx.user.id),
          isNull(crmTransfers.seenByRecipientAt)
        )
      )
      .orderBy(desc(crmTransfers.transferredAt))
      .limit(100);
    return rows.map(r => ({
      ...r.t,
      leadName: r.leadName,
      phone: r.phone,
      byName: r.fromName,
    }));
  }),

  acknowledgeTransfers: salesProcedure.mutation(async ({ ctx }) => {
    const db = await requireDb();
    await db
      .update(crmTransfers)
      .set({ seenByRecipientAt: new Date() })
      .where(
        and(
          eq(crmTransfers.toId, ctx.user.id),
          isNull(crmTransfers.seenByRecipientAt)
        )
      );
    return { ok: true };
  }),

  setArchived: salesProcedure
    .input(
      z.object({
        leadIds: z.array(z.number().int()).min(1).max(500),
        archived: z.boolean(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      for (const leadId of input.leadIds) {
        const lead = await loadLead(ctx, leadId);
        await db
          .update(crmLeads)
          .set({
            isArchived: input.archived,
            archivedAt: input.archived ? new Date() : null,
            archivedById: input.archived ? ctx.user.id : null,
            version: lead.version + 1,
          })
          .where(eq(crmLeads.id, leadId));
        await recordActivity(db, {
          leadId,
          actorId: ctx.user.id,
          creditedToId: lead.assignedToId ?? ctx.user.id,
          eventType: input.archived ? "LEAD_ARCHIVED" : "LEAD_REOPENED",
          summary: input.archived ? "Lead archived" : "Lead reopened",
        });
      }
      return { count: input.leadIds.length };
    }),

  // ───────── enrollment and money ─────────
  enroll: salesProcedure
    .input(
      z.object({
        leadId: z.number().int(),
        courseId: z.number().int().positive().nullish(),
        courseName: z.string().trim().min(1, "Choose a course").max(191),
        batchName: optionalText(150),
        mode: z.enum(LEAD_MODES).nullish(),
        /** Net fee after discount. */
        agreedFee: amountSchema,
        discount: amountSchema.default(0),
        /** First payment, recorded together with the enrollment. */
        initialPayment: z
          .object({
            amount: z.number().positive().max(10_000_000),
            method: z.enum(PAYMENT_METHODS),
            referenceNo: optionalText(120),
          })
          .nullish(),
        /** When the rest is due. */
        dueFollowUpAt: z.date().nullish(),
        /** Also register the student on the website (verified, with a student ID). */
        website: z
          .object({
            courseId: z.number().int().positive(),
            batchId: z.number().int().positive().nullish(),
          })
          .nullish(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const lead = await loadLead(ctx, input.leadId);
      if (input.initialPayment && input.initialPayment.amount > input.agreedFee)
        throw bad("The first payment is more than the fee");
      const prevStatus = normalizeLeadStatus(lead.status);
      const owner = lead.assignedToId ?? ctx.user.id;
      let studentId: string | null = null;
      await db.transaction(async tx => {
        const x = tx as unknown as typeof db;
        let websiteEnrollmentId: number | null = null;
        if (input.website) {
          studentId = await generateStudentId(input.website.courseId);
          const [res] = await x.insert(websiteEnrollments).values({
            studentName: lead.name || "Unnamed",
            studentMobile: (lead.rawPhone || lead.normalizedPhone || "-").slice(
              0,
              20
            ),
            courseId: input.website.courseId,
            batchId: input.website.batchId ?? null,
            paymentMethod: input.initialPayment?.method ?? "Sales desk",
            paymentAccountNumber: "-",
            transactionId:
              input.initialPayment?.referenceNo || `crm:${lead.id}`,
            paymentAmount: String(input.initialPayment?.amount ?? 0),
            status: "verified",
            studentId,
            adminNotes: `Enrolled by sales (CRM lead ${lead.externalLeadId})`,
            verifiedAt: new Date(),
          });
          websiteEnrollmentId = Number((res as { insertId: number }).insertId);
        }
        const [er] = await x.insert(crmEnrollments).values({
          leadId: lead.id,
          enrolledById: ctx.user.id,
          creditedToId: owner,
          courseName: input.courseName,
          batchName: input.batchName,
          mode: input.mode ?? lead.mode,
          agreedFee: money(input.agreedFee),
          discount: money(input.discount),
          websiteEnrollmentId,
        });
        const enrollmentId = Number((er as { insertId: number }).insertId);
        await x
          .update(crmLeads)
          .set({
            status: "Enrolled",
            courseId: input.courseId ?? lead.courseId,
            courseName: input.courseName,
            batchName: input.batchName ?? lead.batchName,
            mode: input.mode ?? lead.mode,
            version: lead.version + 1,
            lastMeaningfulUpdatedAt: new Date(),
          })
          .where(eq(crmLeads.id, lead.id));
        if (input.initialPayment)
          await x.insert(crmPayments).values({
            leadId: lead.id,
            enrollmentId,
            recordedById: ctx.user.id,
            creditedToId: owner,
            entryType: "PAYMENT",
            amount: money(input.initialPayment.amount),
            method: input.initialPayment.method,
            referenceNo: input.initialPayment.referenceNo,
          });
        await applyFollowUpRule(x, {
          leadId: lead.id,
          actorId: ctx.user.id,
          ownerId: lead.assignedToId,
          status: "Enrolled",
          statusChanged: true,
        });
        await recomputeFinancials(x, lead.id);
        if (input.dueFollowUpAt) {
          await x
            .insert(crmFollowUps)
            .values({
              leadId: lead.id,
              scheduledById: ctx.user.id,
              assignedToId: lead.assignedToId,
              dueAt: input.dueFollowUpAt,
              type: "PAYMENT_DUE",
              note: "Collect the remaining fee",
            });
          await syncNextFollowup(x, lead.id);
        }
        await recordActivity(x, {
          leadId: lead.id,
          actorId: ctx.user.id,
          creditedToId: owner,
          eventType: "ENROLLED",
          summary: `Enrolled in ${input.courseName} (net fee ${input.agreedFee.toFixed(2)} BDT${input.discount > 0 ? `, discount ${input.discount.toFixed(2)}` : ""})`,
          previousStatus: prevStatus,
          newStatus: "Enrolled",
        });
      });
      return { studentId };
    }),

  cancelEnrollment: salesProcedure
    .input(
      z.object({
        leadId: z.number().int(),
        enrollmentId: z.number().int(),
        reason: optionalText(300),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const lead = await loadLead(ctx, input.leadId);
      const [enrollment] = await db
        .select()
        .from(crmEnrollments)
        .where(
          and(
            eq(crmEnrollments.id, input.enrollmentId),
            eq(crmEnrollments.leadId, lead.id)
          )
        )
        .limit(1);
      if (!enrollment || enrollment.status !== "ACTIVE")
        throw bad("That enrollment is not active");
      await db.transaction(async tx => {
        const x = tx as unknown as typeof db;
        await x
          .update(crmPayments)
          .set({ enrollmentId: enrollment.id })
          .where(
            and(
              eq(crmPayments.leadId, lead.id),
              isNull(crmPayments.enrollmentId)
            )
          );
        await x
          .update(crmEnrollments)
          .set({
            status: "REVERSED",
            reversedAt: new Date(),
            reversedById: ctx.user.id,
            reversalReason: input.reason ?? "Cancelled",
          })
          .where(eq(crmEnrollments.id, enrollment.id));
        if (enrollment.websiteEnrollmentId)
          await x
            .update(websiteEnrollments)
            .set({ status: "refunded" })
            .where(eq(websiteEnrollments.id, enrollment.websiteEnrollmentId));
        const remaining = await latestActiveEnrollmentId(x, lead.id);
        if (!remaining) {
          await x
            .update(crmLeads)
            .set({ status: "Cancelled", version: lead.version + 1 })
            .where(eq(crmLeads.id, lead.id));
          await applyFollowUpRule(x, {
            leadId: lead.id,
            actorId: ctx.user.id,
            ownerId: lead.assignedToId,
            status: "Cancelled",
            statusChanged: true,
          });
        }
        await recomputeFinancials(x, lead.id);
        await recordActivity(x, {
          leadId: lead.id,
          actorId: ctx.user.id,
          creditedToId: lead.assignedToId ?? ctx.user.id,
          eventType: "ENROLLMENT_REVERSED",
          summary: `Enrollment cancelled${input.reason ? `: ${input.reason}` : ""}`,
        });
      });
      return { ok: true };
    }),

  recordPayment: salesProcedure
    .input(
      z.object({
        leadId: z.number().int(),
        entryType: z.enum(PAYMENT_ENTRY_TYPES).default("PAYMENT"),
        amount: z.number().min(-10_000_000).max(10_000_000),
        method: z.enum(PAYMENT_METHODS).default("BKASH"),
        referenceNo: optionalText(120),
        note: optionalText(500),
        paidAt: z.date().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const lead = await loadLead(ctx, input.leadId);
      if (
        (input.entryType === "PAYMENT" || input.entryType === "REFUND") &&
        input.amount <= 0
      )
        throw bad("Enter an amount above zero");
      if (input.entryType === "ADJUSTMENT" && input.amount === 0)
        throw bad("An adjustment cannot be zero");
      if (input.entryType !== "PAYMENT" && !isManager(ctx))
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Only an Admin can record refunds and adjustments",
        });
      if (normalizeLeadStatus(lead.status) !== "Enrolled" && !isManager(ctx))
        throw bad("Payments are recorded after the lead is enrolled");
      await db.transaction(async tx => {
        const x = tx as unknown as typeof db;
        const enrollmentId = await latestActiveEnrollmentId(x, lead.id);
        await x.insert(crmPayments).values({
          leadId: lead.id,
          enrollmentId,
          recordedById: ctx.user.id,
          creditedToId: lead.assignedToId ?? ctx.user.id,
          entryType: input.entryType,
          amount: money(input.amount),
          method: input.method,
          referenceNo: input.referenceNo,
          note: input.note,
          paidAt: input.paidAt ?? new Date(),
        });
        const totals = await recomputeFinancials(x, lead.id);
        // Keep the website enrollment's amount in step with what has been collected.
        if (enrollmentId) {
          const [enr] = await x
            .select({ site: crmEnrollments.websiteEnrollmentId })
            .from(crmEnrollments)
            .where(eq(crmEnrollments.id, enrollmentId))
            .limit(1);
          if (enr?.site)
            await x
              .update(websiteEnrollments)
              .set({ paymentAmount: String(totals.paid) })
              .where(eq(websiteEnrollments.id, enr.site));
        }
        await recordActivity(x, {
          leadId: lead.id,
          actorId: ctx.user.id,
          creditedToId: lead.assignedToId ?? ctx.user.id,
          eventType: "PAYMENT_RECORDED",
          summary: `${input.entryType.toLowerCase()} of ${input.amount.toFixed(2)} BDT via ${input.method}`,
        });
      });
      return { ok: true };
    }),

  /** Enrolled students who still owe money. */
  dues: salesProcedure
    .input(
      z
        .object({
          ownerId: z.number().int().optional(),
          search: z.string().trim().max(100).optional(),
        })
        .optional()
    )
    .query(async ({ ctx, input }) => {
      const db = await requireDb();
      const where: SQL[] = [
        eq(crmLeads.status, "Enrolled"),
        eq(crmLeads.isArchived, false),
        sql`${crmLeads.due} > 0`,
      ];
      if (!isManager(ctx)) where.push(eq(crmLeads.assignedToId, ctx.user.id));
      else if (input?.ownerId)
        where.push(eq(crmLeads.assignedToId, input.ownerId));
      if (input?.search) {
        const term = `%${input.search.replace(/[%_]/g, "")}%`;
        where.push(
          or(like(crmLeads.name, term), like(crmLeads.normalizedPhone, term))!
        );
      }
      const rows = await db
        .select({ lead: crmLeads, ownerName: appUsers.name })
        .from(crmLeads)
        .leftJoin(appUsers, eq(appUsers.id, crmLeads.assignedToId))
        .where(and(...where))
        .orderBy(desc(crmLeads.due))
        .limit(500);
      return rows.map(r => ({ ...r.lead, ownerName: r.ownerName }));
    }),

  /** Money report between two dates (Dhaka days, inclusive). */
  financials: salesProcedure
    .input(z.object({ from: z.date(), to: z.date() }))
    .query(async ({ ctx, input }) => {
      const db = await requireDb();
      const mine = isManager(ctx)
        ? undefined
        : eq(crmPayments.creditedToId, ctx.user.id);
      const range = and(
        gte(crmPayments.paidAt, input.from),
        lt(crmPayments.paidAt, new Date(input.to.getTime() + 86_400_000)),
        mine
      );
      const net = sql<string>`coalesce(sum(case when ${crmPayments.entryType} = 'REFUND' then -${crmPayments.amount} else ${crmPayments.amount} end), 0)`;
      const [byMethod, byOwner, byDay, enrolled] = await Promise.all([
        db
          .select({ method: crmPayments.method, total: net })
          .from(crmPayments)
          .where(range)
          .groupBy(crmPayments.method),
        db
          .select({
            id: crmPayments.creditedToId,
            name: appUsers.name,
            total: net,
          })
          .from(crmPayments)
          .leftJoin(appUsers, eq(appUsers.id, crmPayments.creditedToId))
          .where(range)
          .groupBy(crmPayments.creditedToId, appUsers.name),
        db
          .select({
            day: sql<string>`date(convert_tz(${crmPayments.paidAt}, '+00:00', '+06:00'))`,
            total: net,
          })
          .from(crmPayments)
          .where(range)
          .groupBy(
            sql`date(convert_tz(${crmPayments.paidAt}, '+00:00', '+06:00'))`
          )
          .orderBy(sql`1`),
        db
          .select({
            n: count(),
            fee: sql<string>`coalesce(sum(${crmEnrollments.agreedFee}), 0)`,
            discount: sql<string>`coalesce(sum(${crmEnrollments.discount}), 0)`,
          })
          .from(crmEnrollments)
          .where(
            and(
              eq(crmEnrollments.status, "ACTIVE"),
              gte(crmEnrollments.enrolledAt, input.from),
              lt(
                crmEnrollments.enrolledAt,
                new Date(input.to.getTime() + 86_400_000)
              ),
              isManager(ctx)
                ? undefined
                : eq(crmEnrollments.creditedToId, ctx.user.id)
            )
          ),
      ]);
      return {
        collected: byMethod.reduce((s, r) => s + num(r.total), 0),
        byMethod: byMethod.map(r => ({
          method: r.method,
          total: num(r.total),
        })),
        byOwner: byOwner.map(r => ({
          id: r.id,
          name: r.name,
          total: num(r.total),
        })),
        byDay: byDay.map(r => ({ day: String(r.day), total: num(r.total) })),
        enrollments: num(enrolled[0]?.n),
        agreedFees: num(enrolled[0]?.fee),
        discounts: num(enrolled[0]?.discount),
      };
    }),

  activity: salesProcedure
    .input(
      z.object({
        userId: z.number().int().optional(),
        page: z.number().int().min(1).default(1),
      })
    )
    .query(async ({ ctx, input }) => {
      const db = await requireDb();
      const where: SQL[] = [];
      if (!isManager(ctx))
        where.push(eq(crmActivity.creditedToId, ctx.user.id));
      else if (input.userId)
        where.push(eq(crmActivity.creditedToId, input.userId));
      const rows = await db
        .select({
          a: crmActivity,
          actor: appUsers.name,
          leadName: crmLeads.name,
        })
        .from(crmActivity)
        .leftJoin(appUsers, eq(appUsers.id, crmActivity.actorId))
        .leftJoin(crmLeads, eq(crmLeads.id, crmActivity.leadId))
        .where(where.length ? and(...where) : undefined)
        .orderBy(desc(crmActivity.occurredAt))
        .limit(50)
        .offset((input.page - 1) * 50);
      return rows.map(r => ({
        ...r.a,
        actorName: r.actor,
        leadName: r.leadName,
      }));
    }),

  // ───────── team messages ─────────
  messages: salesProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    const rows = await db
      .select({
        m: crmMessages,
        sender: appUsers.name,
        readAt: crmMessageReads.readAt,
      })
      .from(crmMessages)
      .leftJoin(appUsers, eq(appUsers.id, crmMessages.senderId))
      .leftJoin(
        crmMessageReads,
        and(
          eq(crmMessageReads.messageId, crmMessages.id),
          eq(crmMessageReads.userId, ctx.user.id)
        )
      )
      .where(
        isManager(ctx)
          ? undefined
          : or(
              eq(crmMessages.target, "ALL"),
              eq(crmMessages.recipientId, ctx.user.id)
            )
      )
      .orderBy(desc(crmMessages.createdAt))
      .limit(100);
    return rows.map(r => ({ ...r.m, senderName: r.sender, readAt: r.readAt }));
  }),

  sendMessage: salesProcedure
    .input(
      z.object({
        target: z.enum(["ALL", "SPECIFIC"]),
        recipientId: z.number().int().nullish(),
        title: optionalText(200),
        body: z.string().trim().min(1).max(4000),
        priority: z.enum(["NORMAL", "IMPORTANT", "URGENT"]).default("NORMAL"),
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (!isManager(ctx))
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Only an Admin can send team messages",
        });
      if (input.target === "SPECIFIC" && !input.recipientId)
        throw bad("Choose who to send it to");
      const db = await requireDb();
      await db
        .insert(crmMessages)
        .values({
          senderId: ctx.user.id,
          target: input.target,
          recipientId: input.target === "SPECIFIC" ? input.recipientId! : null,
          title: input.title,
          body: input.body,
          priority: input.priority,
        });
      return { ok: true };
    }),

  markMessagesRead: salesProcedure
    .input(z.object({ ids: z.array(z.number().int()).max(200) }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      for (const messageId of input.ids)
        await db
          .insert(crmMessageReads)
          .values({ messageId, userId: ctx.user.id })
          .onDuplicateKeyUpdate({ set: { readAt: new Date() } });
      return { ok: true };
    }),

  // ───────── WhatsApp bulk messages (Admin) ─────────
  whatsappStatus: salesProcedure.query(async ({ ctx }) => {
    if (!isManager(ctx)) return { configured: false, templates: [], batches: [] };
    return { configured: isWhatsAppConfigured(), templates: await listTemplates(), batches: await listBatches() };
  }),

  whatsappSend: salesProcedure
    .input(
      z.object({
        leadIds: z.array(z.number().int().positive()).min(1).max(500),
        idempotencyKey: z.string().trim().min(8).max(128),
        mode: z.enum(["TEXT", "TEMPLATE"]),
        messageBody: z.string().max(4000).nullish(),
        templateId: z.number().int().positive().nullish(),
        fallbackTemplateId: z.number().int().positive().nullish(),
        templateParams: z.record(z.string(), z.string().max(1000)).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (!isManager(ctx)) throw new TRPCError({ code: "FORBIDDEN", message: "Only an Admin can send bulk messages" });
      return executeBulkSend(ctx.user.id, input);
    }),

  whatsappBatch: salesProcedure.input(z.object({ id: z.number().int() })).query(async ({ ctx, input }) => {
    if (!isManager(ctx)) throw new TRPCError({ code: "FORBIDDEN", message: "Admin only" });
    return getBatchDetail(input.id, ctx.user.id, true);
  }),

  // ───────── work hours ─────────
  /** Called every minute while the CRM is open. Extends the current stretch or starts a new one. */
  heartbeat: salesProcedure.mutation(async ({ ctx }) => {
    const db = await requireDb();
    const now = new Date();
    const [open] = await db
      .select()
      .from(crmPresence)
      .where(
        and(eq(crmPresence.userId, ctx.user.id), isNull(crmPresence.offlineAt))
      )
      .orderBy(desc(crmPresence.id))
      .limit(1);
    if (
      open &&
      now.getTime() - new Date(open.lastActiveAt).getTime() < 3 * 60_000
    ) {
      await db
        .update(crmPresence)
        .set({ lastActiveAt: now })
        .where(eq(crmPresence.id, open.id));
    } else {
      if (open)
        await db
          .update(crmPresence)
          .set({ offlineAt: open.lastActiveAt })
          .where(eq(crmPresence.id, open.id));
      await db
        .insert(crmPresence)
        .values({ userId: ctx.user.id, onlineAt: now, lastActiveAt: now });
    }
    return { ok: true };
  }),

  /** Hours online per person for each of the last N Dhaka days. */
  workHours: salesProcedure
    .input(z.object({ days: z.number().int().min(1).max(31).default(7) }))
    .query(async ({ ctx, input }) => {
      const db = await requireDb();
      const since = new Date(
        dhakaDayBounds().start.getTime() - (input.days - 1) * 86_400_000
      );
      const rows = await db
        .select({
          userId: crmPresence.userId,
          name: appUsers.name,
          onlineAt: crmPresence.onlineAt,
          lastActiveAt: crmPresence.lastActiveAt,
          offlineAt: crmPresence.offlineAt,
        })
        .from(crmPresence)
        .leftJoin(appUsers, eq(appUsers.id, crmPresence.userId))
        .where(
          and(
            gte(crmPresence.onlineAt, since),
            isManager(ctx) ? undefined : eq(crmPresence.userId, ctx.user.id)
          )
        )
        .orderBy(asc(crmPresence.onlineAt));
      const totals = new Map<
        string,
        { userId: number; name: string | null; day: string; minutes: number }
      >();
      for (const r of rows) {
        const end = new Date(r.offlineAt ?? r.lastActiveAt).getTime();
        const minutes = Math.max(
          0,
          (end - new Date(r.onlineAt).getTime()) / 60_000
        );
        const day = new Date(new Date(r.onlineAt).getTime() + 6 * 3_600_000)
          .toISOString()
          .slice(0, 10);
        const key = `${r.userId}|${day}`;
        const row = totals.get(key) ?? {
          userId: r.userId,
          name: r.name,
          day,
          minutes: 0,
        };
        row.minutes += minutes;
        totals.set(key, row);
      }
      return [...totals.values()].map(r => ({
        ...r,
        minutes: Math.round(r.minutes),
      }));
    }),

  /** Leads as CSV text (formula-safe). Sales members export only their own. */
  exportCsv: salesProcedure.mutation(async ({ ctx }) => {
    const db = await requireDb();
    const rows = await db
      .select({ lead: crmLeads, owner: appUsers.name })
      .from(crmLeads)
      .leftJoin(appUsers, eq(appUsers.id, crmLeads.assignedToId))
      .where(
        isManager(ctx) ? undefined : eq(crmLeads.assignedToId, ctx.user.id)
      )
      .orderBy(asc(crmLeads.id));
    const safe = (v: unknown) => {
      let s = v == null ? "" : String(v);
      if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
      return `"${s.replace(/"/g, '""')}"`;
    };
    const head = [
      "ID",
      "Name",
      "Phone",
      "Source",
      "Type",
      "Course",
      "Mode",
      "Status",
      "Priority",
      "Owner",
      "Fee",
      "Discount",
      "Paid",
      "Due",
      "Next follow-up",
      "Created",
    ];
    const lines = rows.map(({ lead: l, owner }) =>
      [
        l.externalLeadId,
        l.name,
        l.rawPhone,
        l.leadSource,
        l.leadType,
        l.courseName,
        l.mode,
        l.status,
        l.priority,
        owner,
        l.courseFee,
        l.discount,
        l.paid,
        l.due,
        l.nextFollowupAt?.toISOString(),
        l.createdAt.toISOString(),
      ]
        .map(safe)
        .join(",")
    );
    return { csv: [head.map(safe).join(","), ...lines].join("\n") };
  }),
});
