/**
 * WhatsApp bulk messaging for the sales CRM (Meta WhatsApp Cloud API).
 * Ported from Lead_Management_Sass: consent and opt-out rules, the 24-hour window,
 * idempotent batches, per-recipient delivery tracking and the delivery webhook.
 */
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { ENV } from "./_core/env";
import { normalizePhone, normalizeWhatsAppE164Phone } from "./salesPhone";
import { requireDb, type Exec } from "./salesCore";
import { crmLeads, crmWaBatches, crmWaRecipients, crmWaTemplates } from "./database/schema";

export class WhatsAppProviderError extends Error {
  constructor(
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = "WhatsAppProviderError";
  }
}

export interface WhatsAppProvider {
  sendText(p: { toWaId: string; body: string }): Promise<{ providerMessageId: string }>;
  sendTemplate(p: {
    toWaId: string;
    templateName: string;
    languageCode: string;
    parameters: string[];
  }): Promise<{ providerMessageId: string }>;
}

class MetaProvider implements WhatsAppProvider {
  private async post(body: Record<string, unknown>) {
    const { apiBaseUrl, phoneNumberId, accessToken } = ENV.whatsapp;
    if (!phoneNumberId || !accessToken)
      throw new WhatsAppProviderError("PROVIDER_NOT_CONFIGURED", "WhatsApp credentials are not set on the server.");
    let res: Response;
    try {
      res = await fetch(`${apiBaseUrl.replace(/\/+$/, "")}/${encodeURIComponent(phoneNumberId)}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    } catch (error: any) {
      throw new WhatsAppProviderError("NETWORK_ERROR", String(error?.message || "Could not reach WhatsApp").slice(0, 260));
    }
    const json: any = await res.json().catch(() => null);
    if (!res.ok)
      throw new WhatsAppProviderError(
        json?.error?.code ? `META_${json.error.code}` : `HTTP_${res.status}`,
        String(json?.error?.message || `WhatsApp returned HTTP ${res.status}`).slice(0, 260)
      );
    const id = json?.messages?.[0]?.id;
    if (!id) throw new WhatsAppProviderError("MISSING_MESSAGE_ID", "WhatsApp did not return a message id.");
    return { providerMessageId: String(id) };
  }
  sendText(p: { toWaId: string; body: string }) {
    return this.post({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: p.toWaId,
      type: "text",
      text: { preview_url: true, body: p.body },
    });
  }
  sendTemplate(p: { toWaId: string; templateName: string; languageCode: string; parameters: string[] }) {
    return this.post({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: p.toWaId,
      type: "template",
      template: {
        name: p.templateName,
        language: { code: p.languageCode },
        ...(p.parameters.length
          ? { components: [{ type: "body", parameters: p.parameters.map(text => ({ type: "text", text })) }] }
          : {}),
      },
    });
  }
}

class SandboxProvider implements WhatsAppProvider {
  private id = () => ({ providerMessageId: `wamid.local_test_${Date.now()}_${Math.random().toString(36).slice(2, 8)}` });
  async sendText() {
    return this.id();
  }
  async sendTemplate() {
    return this.id();
  }
}

let providerOverride: WhatsAppProvider | null = null;
/** Tests plug in a fake sender. */
export const setWhatsAppProviderForTests = (p: WhatsAppProvider | null) => {
  providerOverride = p;
};
const hasCredentials = () => Boolean(ENV.whatsapp.phoneNumberId.trim() && ENV.whatsapp.accessToken.trim());
export const isWhatsAppConfigured = () => providerOverride !== null || hasCredentials() || ENV.whatsapp.localTestMode;
const activeProvider = (): WhatsAppProvider =>
  providerOverride ?? (hasCredentials() ? new MetaProvider() : ENV.whatsapp.localTestMode ? new SandboxProvider() : new MetaProvider());

// ───────── templates ─────────
export type TemplateDto = {
  id: number;
  name: string;
  displayName: string;
  languageCode: string;
  category: "UTILITY" | "MARKETING";
  bodyPreview: string;
  variableNames: string[];
};

const parseVars = (raw: unknown): string[] => {
  try {
    const v = JSON.parse(String(raw ?? "[]"));
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
};
const toDto = (r: typeof crmWaTemplates.$inferSelect): TemplateDto => ({
  id: r.id,
  name: r.name,
  displayName: r.displayName,
  languageCode: r.languageCode,
  category: r.category,
  bodyPreview: r.bodyPreview,
  variableNames: parseVars(r.variableNamesJson),
});

let lastTemplateSync = 0;

/** Pull approved templates from Meta (at most once a minute). Failures keep what is stored. */
async function syncTemplatesFromMeta() {
  const { businessAccountId, accessToken, apiBaseUrl } = ENV.whatsapp;
  if (providerOverride || ENV.whatsapp.localTestMode || !businessAccountId || !accessToken) return;
  if (Date.now() - lastTemplateSync < 60_000) return;
  lastTemplateSync = Date.now();
  try {
    const res = await fetch(`${apiBaseUrl.replace(/\/+$/, "")}/${encodeURIComponent(businessAccountId)}/message_templates?limit=100`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return;
    const json: any = await res.json();
    const db = await requireDb();
    for (const tpl of Array.isArray(json?.data) ? json.data : []) {
      if (String(tpl?.status || "").toUpperCase() !== "APPROVED") continue;
      const name = String(tpl?.name || "").trim();
      const lang = String(tpl?.language || "en_US").trim();
      if (!name) continue;
      const comps: any[] = Array.isArray(tpl?.components) ? tpl.components : [];
      // Media headers, carousels and buttons with variables are not supported here.
      const unsupported = comps.some(c => {
        const type = String(c?.type || "").toUpperCase();
        if (type === "CAROUSEL") return true;
        if (type === "HEADER") return String(c?.format || "TEXT").toUpperCase() !== "TEXT" || /\{\{\d+\}\}/.test(String(c?.text || ""));
        if (type === "BUTTONS") return (c.buttons || []).some((b: any) => /\{\{\d+\}\}/.test(String(b?.url || "")));
        return false;
      });
      if (unsupported) continue;
      const body = String(comps.find(c => String(c?.type || "").toUpperCase() === "BODY")?.text || name).trim();
      const count = Math.max(0, ...[...body.matchAll(/\{\{(\d+)\}\}/g)].map(m => Number(m[1])));
      const vars = Array.from({ length: count }, (_, i) => `var_${i + 1}`);
      const values = {
        name,
        displayName: name.replace(/[_-]+/g, " ").replace(/\b\w/g, c => c.toUpperCase()),
        languageCode: lang,
        category: String(tpl?.category || "").toUpperCase() === "MARKETING" ? ("MARKETING" as const) : ("UTILITY" as const),
        bodyPreview: body,
        variableNamesJson: JSON.stringify(vars),
        approvalStatus: "APPROVED" as const,
        isActive: true,
      };
      await db.insert(crmWaTemplates).values(values).onDuplicateKeyUpdate({
        set: { bodyPreview: values.bodyPreview, approvalStatus: "APPROVED", isActive: true },
      });
    }
  } catch {
    // keep the stored templates
  }
}

export async function listTemplates(): Promise<TemplateDto[]> {
  await syncTemplatesFromMeta();
  const db = await requireDb();
  const rows = await db
    .select()
    .from(crmWaTemplates)
    .where(and(eq(crmWaTemplates.approvalStatus, "APPROVED"), eq(crmWaTemplates.isActive, true)))
    .orderBy(crmWaTemplates.displayName);
  return rows.map(toDto);
}

async function templateById(id: number) {
  const db = await requireDb();
  const [row] = await db
    .select()
    .from(crmWaTemplates)
    .where(and(eq(crmWaTemplates.id, id), eq(crmWaTemplates.approvalStatus, "APPROVED"), eq(crmWaTemplates.isActive, true)))
    .limit(1);
  if (!row) throw new TRPCError({ code: "BAD_REQUEST", message: "That WhatsApp template is not found or not approved." });
  return toDto(row);
}

// ───────── message text ─────────
type LeadContext = { name: string | null; courseName: string | null; batchName: string | null };

function resolveParameters(names: string[], lead: LeadContext, params: Record<string, string>) {
  return names.map(n => {
    const explicit = params[n]?.trim();
    if (explicit) return explicit;
    switch (n) {
      case "student_name":
      case "name":
        return lead.name?.trim() || "Student";
      case "course_name":
      case "course":
        return lead.courseName?.trim() || "Course";
      case "batch_name":
      case "batch":
        return lead.batchName?.trim() || "Upcoming Batch";
      case "demo_time":
        return params.demoTime?.trim() || "Scheduled Time";
      case "class_link":
        return params.classLink?.trim() || "Link will be shared before class";
      default:
        return "-";
    }
  });
}
const renderTemplate = (body: string, values: string[]) =>
  body.replace(/\{\{(\d+)\}\}/g, (_m, i) => values[Number(i) - 1] ?? "");
const renderFreeText = (raw: string, lead: LeadContext, params: Record<string, string>) =>
  raw
    .replace(/\{name\}/gi, lead.name?.trim() || "Student")
    .replace(/\{course\}/gi, lead.courseName?.trim() || "Course")
    .replace(/\{batch\}/gi, lead.batchName?.trim() || "Upcoming Batch")
    .replace(/\{demoTime\}/gi, params.demo_time?.trim() || params.demoTime?.trim() || "")
    .replace(/\{classLink\}/gi, params.class_link?.trim() || params.classLink?.trim() || "")
    .trim();

/** Free text is only allowed within 24 hours of the person's last message. */
const within24h = (last: Date | null, now: number) => {
  if (!last) return false;
  const elapsed = now - new Date(last).getTime();
  return elapsed >= -60_000 && elapsed <= 24 * 3_600_000;
};

// ───────── batches ─────────
async function syncBatchCounts(db: Exec, batchId: number, markCompleted: boolean) {
  const [agg] = await db
    .select({
      accepted: sql<number>`coalesce(sum(case when ${crmWaRecipients.status} in ('ACCEPTED','DELIVERED','READ') then 1 else 0 end), 0)`,
      skipped: sql<number>`coalesce(sum(case when ${crmWaRecipients.status} = 'SKIPPED' then 1 else 0 end), 0)`,
      failed: sql<number>`coalesce(sum(case when ${crmWaRecipients.status} = 'FAILED' then 1 else 0 end), 0)`,
      inflight: sql<number>`coalesce(sum(case when ${crmWaRecipients.status} in ('PENDING','SENDING') then 1 else 0 end), 0)`,
    })
    .from(crmWaRecipients)
    .where(eq(crmWaRecipients.batchId, batchId));
  const complete = markCompleted && Number(agg?.inflight ?? 0) === 0;
  await db
    .update(crmWaBatches)
    .set({
      acceptedCount: Number(agg?.accepted ?? 0),
      skippedCount: Number(agg?.skipped ?? 0),
      failedCount: Number(agg?.failed ?? 0),
      ...(complete ? { status: "COMPLETED" as const, completedAt: new Date() } : {}),
    })
    .where(eq(crmWaBatches.id, batchId));
}

export async function getBatchDetail(batchId: number, actorId: number, isAdmin: boolean) {
  const db = await requireDb();
  const [batch] = await db.select().from(crmWaBatches).where(eq(crmWaBatches.id, batchId)).limit(1);
  if (!batch || (!isAdmin && batch.actorId !== actorId))
    throw new TRPCError({ code: "NOT_FOUND", message: "Batch not found" });
  const rows = await db
    .select({ r: crmWaRecipients, externalLeadId: crmLeads.externalLeadId, leadName: crmLeads.name })
    .from(crmWaRecipients)
    .leftJoin(crmLeads, eq(crmLeads.id, crmWaRecipients.leadId))
    .where(eq(crmWaRecipients.batchId, batchId))
    .orderBy(crmWaRecipients.id);
  const delivered = rows.filter(x => x.r.status === "DELIVERED" || x.r.status === "READ").length;
  return {
    id: batch.id,
    mode: batch.sendMode,
    status: batch.status,
    requestedCount: batch.requestedCount,
    acceptedCount: batch.acceptedCount,
    deliveredCount: delivered,
    skippedCount: batch.skippedCount,
    failedCount: batch.failedCount,
    createdAt: batch.createdAt,
    completedAt: batch.completedAt,
    recipients: rows.map(x => ({
      id: x.r.id,
      leadId: x.r.leadId,
      externalLeadId: x.externalLeadId,
      leadName: x.leadName,
      phone: x.r.phoneE164,
      channel: x.r.deliveryChannel,
      status: x.r.status,
      skipReason: x.r.skipReason,
      errorCode: x.r.errorCode,
      errorMessage: x.r.errorMessage,
      acceptedAt: x.r.acceptedAt,
      deliveredAt: x.r.deliveredAt,
      readAt: x.r.readAt,
    })),
  };
}

export async function listBatches() {
  const db = await requireDb();
  return db.select().from(crmWaBatches).orderBy(desc(crmWaBatches.id)).limit(30);
}

const isDuplicateKey = (e: any) => e?.errno === 1062 || e?.cause?.errno === 1062;

export type BulkSendInput = {
  leadIds: number[];
  idempotencyKey: string;
  mode: "TEXT" | "TEMPLATE";
  messageBody?: string | null;
  templateId?: number | null;
  fallbackTemplateId?: number | null;
  templateParams?: Record<string, string>;
};

/**
 * Send one message each to the chosen leads. Re-sending with the same key returns the
 * earlier batch instead of messaging people twice.
 */
export async function executeBulkSend(actorId: number, input: BulkSendInput) {
  if (!isWhatsAppConfigured())
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "WhatsApp is not set up yet. Add the WhatsApp settings to the server first." });
  const db = await requireDb();
  const leadIds = [...new Set(input.leadIds.filter(id => Number.isInteger(id) && id > 0))];
  if (!leadIds.length) throw new TRPCError({ code: "BAD_REQUEST", message: "Select at least one contact." });
  const body = input.messageBody?.trim() || "";
  const params = input.templateParams || {};
  let primary: TemplateDto | null = null;
  let fallback: TemplateDto | null = null;
  if (input.mode === "TEMPLATE") {
    if (!input.templateId) throw new TRPCError({ code: "BAD_REQUEST", message: "Choose an approved WhatsApp template." });
    primary = await templateById(input.templateId);
  } else {
    if (!body) throw new TRPCError({ code: "BAD_REQUEST", message: "Message text cannot be empty." });
    if (input.fallbackTemplateId) fallback = await templateById(input.fallbackTemplateId);
  }

  const [existing] = await db
    .select()
    .from(crmWaBatches)
    .where(and(eq(crmWaBatches.actorId, actorId), eq(crmWaBatches.idempotencyKey, input.idempotencyKey)))
    .limit(1);
  let batchId: number;
  if (existing) {
    if (existing.status === "COMPLETED") return getBatchDetail(existing.id, actorId, true);
    batchId = existing.id;
  } else {
    try {
      batchId = await db.transaction(async tx => {
        const x = tx as unknown as Exec;
        const now = Date.now();
        const [created] = await x.insert(crmWaBatches).values({
          actorId,
          idempotencyKey: input.idempotencyKey,
          sendMode: input.mode,
          messageBody: input.mode === "TEXT" ? body : null,
          templateId: primary?.id ?? null,
          templateName: primary?.name ?? fallback?.name ?? null,
          fallbackTemplateId: fallback?.id ?? null,
          templateParamsJson: JSON.stringify(params),
          requestedCount: leadIds.length,
        });
        const id = Number((created as { insertId: number }).insertId);
        const leads = await x.select().from(crmLeads).where(inArray(crmLeads.id, leadIds));
        const byId = new Map(leads.map(l => [l.id, l]));
        // Someone who opted out must never be messaged, even through a duplicate contact.
        const optedOut = new Set<string>();
        for (const l of leads)
          if (l.whatsappOptedOutAt) {
            const p = normalizeWhatsAppE164Phone(l.normalizedPhone || l.rawPhone);
            if (p.e164) optedOut.add(p.e164);
          }
        const seen = new Set<string>();
        const skip = (leadId: number | null, requested: number, reason: string, phone: string | null = null) =>
          x.insert(crmWaRecipients).values({ batchId: id, requestedLeadId: requested, leadId, phoneE164: phone, status: "SKIPPED", skipReason: reason });
        for (const requested of leadIds) {
          const lead = byId.get(requested);
          if (!lead) {
            await skip(null, requested, "LEAD_NOT_FOUND");
            continue;
          }
          const phone = normalizeWhatsAppE164Phone(lead.normalizedPhone || lead.rawPhone);
          if (!phone.valid || !phone.e164) {
            await skip(lead.id, requested, "INVALID_NUMBER");
            continue;
          }
          if (lead.whatsappOptedOutAt || optedOut.has(phone.e164)) {
            await skip(lead.id, requested, "OPTED_OUT", phone.e164);
            continue;
          }
          if (!lead.whatsappOptIn) {
            await skip(lead.id, requested, "NO_CONSENT", phone.e164);
            continue;
          }
          if (seen.has(phone.e164)) {
            await skip(lead.id, requested, "DUPLICATE_NUMBER", phone.e164);
            continue;
          }
          seen.add(phone.e164);
          const ctx: LeadContext = { name: lead.name, courseName: lead.courseName, batchName: lead.batchName };
          let channel: "TEXT" | "TEMPLATE";
          let text: string;
          if (primary) {
            channel = "TEMPLATE";
            text = renderTemplate(primary.bodyPreview, resolveParameters(primary.variableNames, ctx, params));
          } else if (within24h(lead.whatsappLastInboundAt, now)) {
            channel = "TEXT";
            text = renderFreeText(body, ctx, params);
          } else if (fallback) {
            channel = "TEMPLATE";
            text = renderTemplate(fallback.bodyPreview, resolveParameters(fallback.variableNames, ctx, params));
          } else {
            await skip(lead.id, requested, "OUTSIDE_24H_WINDOW", phone.e164);
            continue;
          }
          await x.insert(crmWaRecipients).values({
            batchId: id,
            requestedLeadId: requested,
            leadId: lead.id,
            phoneE164: phone.e164,
            dedupPhoneKey: phone.e164,
            deliveryChannel: channel,
            renderedMessage: text,
            status: "PENDING",
          });
        }
        return id;
      });
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
      const [race] = await db
        .select()
        .from(crmWaBatches)
        .where(and(eq(crmWaBatches.actorId, actorId), eq(crmWaBatches.idempotencyKey, input.idempotencyKey)))
        .limit(1);
      if (!race) throw error;
      if (race.status === "COMPLETED") return getBatchDetail(race.id, actorId, true);
      batchId = race.id;
    }
  }

  const [batch] = await db.select().from(crmWaBatches).where(eq(crmWaBatches.id, batchId)).limit(1);
  const stored: Record<string, string> = (() => {
    try {
      return JSON.parse(batch?.templateParamsJson || "{}") || {};
    } catch {
      return {};
    }
  })();
  const batchTemplateId = batch?.templateId ?? batch?.fallbackTemplateId ?? null;
  const template = batchTemplateId ? await templateById(batchTemplateId) : null;
  const pending = await db
    .select({ r: crmWaRecipients, name: crmLeads.name, course: crmLeads.courseName, batchName: crmLeads.batchName })
    .from(crmWaRecipients)
    .leftJoin(crmLeads, eq(crmLeads.id, crmWaRecipients.leadId))
    .where(and(eq(crmWaRecipients.batchId, batchId), eq(crmWaRecipients.status, "PENDING")))
    .orderBy(crmWaRecipients.id);
  const provider = activeProvider();
  for (const row of pending) {
    // Claim the row first so two overlapping requests never send twice.
    const claimed = await db
      .update(crmWaRecipients)
      .set({ status: "SENDING" })
      .where(and(eq(crmWaRecipients.id, row.r.id), eq(crmWaRecipients.status, "PENDING")));
    if (!(claimed as any)[0]?.affectedRows) continue;
    const waId = String(row.r.phoneE164 || "").replace(/^\+/, "");
    try {
      let result: { providerMessageId: string };
      if (row.r.deliveryChannel === "TEMPLATE") {
        if (!template) throw new WhatsAppProviderError("MISSING_TEMPLATE", "The approved template is missing.");
        result = await provider.sendTemplate({
          toWaId: waId,
          templateName: template.name,
          languageCode: template.languageCode,
          parameters: resolveParameters(template.variableNames, { name: row.name, courseName: row.course, batchName: row.batchName }, stored),
        });
      } else {
        result = await provider.sendText({ toWaId: waId, body: row.r.renderedMessage || "" });
      }
      await db
        .update(crmWaRecipients)
        .set({ status: "ACCEPTED", providerMessageId: result.providerMessageId, acceptedAt: new Date() })
        .where(and(eq(crmWaRecipients.id, row.r.id), eq(crmWaRecipients.status, "SENDING")));
    } catch (error: any) {
      await db
        .update(crmWaRecipients)
        .set({
          status: "FAILED",
          errorCode: error instanceof WhatsAppProviderError ? error.code : String(error?.code || "SEND_FAILED").slice(0, 75),
          errorMessage: String(error?.message || "Failed to send").slice(0, 290),
        })
        .where(eq(crmWaRecipients.id, row.r.id));
    }
  }
  await syncBatchCounts(db, batchId, true);
  return getBatchDetail(batchId, actorId, true);
}

// ───────── Meta webhook ─────────
/**
 * Delivery receipts move ACCEPTED to DELIVERED / READ / FAILED only when WhatsApp confirms.
 * Inbound messages open the 24-hour window, and STOP / START change consent.
 */
export async function processWebhook(payload: any) {
  const db = await requireDb();
  let statusUpdates = 0;
  let inbound = 0;
  const touched = new Set<number>();
  for (const entry of Array.isArray(payload?.entry) ? payload.entry : []) {
    for (const change of Array.isArray(entry?.changes) ? entry.changes : []) {
      const value = change?.value;
      if (!value || typeof value !== "object") continue;
      for (const st of Array.isArray(value.statuses) ? value.statuses : []) {
        const id = st?.id ? String(st.id).trim() : "";
        const status = st?.status ? String(st.status).toLowerCase().trim() : "";
        if (!id || !status) continue;
        const at = st?.timestamp && /^\d+$/.test(String(st.timestamp)) ? new Date(Number(st.timestamp) * 1000) : new Date();
        const hit = eq(crmWaRecipients.providerMessageId, id);
        const batches = await db.selectDistinct({ id: crmWaRecipients.batchId }).from(crmWaRecipients).where(hit);
        batches.forEach(b => touched.add(b.id));
        let res: any;
        if (status === "delivered")
          res = await db
            .update(crmWaRecipients)
            .set({ status: sql`case when ${crmWaRecipients.status} = 'READ' then 'READ' else 'DELIVERED' end` as any, deliveredAt: sql`coalesce(${crmWaRecipients.deliveredAt}, ${at})` as any })
            .where(hit);
        else if (status === "read")
          res = await db
            .update(crmWaRecipients)
            .set({ status: "READ", deliveredAt: sql`coalesce(${crmWaRecipients.deliveredAt}, ${at})` as any, readAt: sql`coalesce(${crmWaRecipients.readAt}, ${at})` as any })
            .where(hit);
        else if (status === "failed")
          res = await db
            .update(crmWaRecipients)
            .set({
              status: "FAILED",
              errorCode: st?.errors?.[0]?.code ? `META_${st.errors[0].code}` : "DELIVERY_FAILED",
              errorMessage: String(st?.errors?.[0]?.title || "WhatsApp reported a delivery failure").slice(0, 290),
            })
            .where(and(hit, sql`${crmWaRecipients.status} not in ('DELIVERED','READ')`));
        statusUpdates += Number(res?.[0]?.affectedRows ?? 0);
      }
      for (const msg of Array.isArray(value.messages) ? value.messages : []) {
        const from = msg?.from ? String(msg.from).trim() : "";
        const phone = normalizeWhatsAppE164Phone(from);
        if (!phone.valid || !phone.waId) continue;
        const at = msg?.timestamp && /^\d+$/.test(String(msg.timestamp)) ? new Date(Number(msg.timestamp) * 1000) : new Date();
        const text = String(msg?.text?.body ?? msg?.button?.text ?? "").trim().toUpperCase();
        // Leads store Bangladesh numbers as 01XXXXXXXXX and others as +<digits>.
        const candidates = [...new Set([phone.e164, normalizePhone(from)].filter((v): v is string => Boolean(v)))];
        const where = inArray(crmLeads.normalizedPhone, candidates);
        const set =
          text === "STOP" || text === "UNSUBSCRIBE"
            ? { whatsappLastInboundAt: at, whatsappOptIn: false, whatsappOptedOutAt: sql`coalesce(${crmLeads.whatsappOptedOutAt}, ${at})` as any }
            : text === "START"
              ? { whatsappLastInboundAt: at, whatsappOptIn: true, whatsappOptedOutAt: null }
              : { whatsappLastInboundAt: at };
        const res: any = await db.update(crmLeads).set(set).where(where);
        inbound += Number(res?.[0]?.affectedRows ?? 0);
      }
    }
  }
  for (const id of touched) await syncBatchCounts(db, id, false);
  return { statusUpdatesProcessed: statusUpdates, inboundMessagesProcessed: inbound };
}
