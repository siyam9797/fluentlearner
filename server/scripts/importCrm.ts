/**
 * Import a Lead_Management_Sass database into the sales CRM tables.
 *
 *   npx tsx server/scripts/importCrm.ts --source mysql://user:pass@host:3306/fluentlearner_crm
 *       [--map users.json]   who each source staff member is in this system
 *       [--commit]           write the data (the default is a dry run that rolls back)
 *
 * The map file is { "<source username>": <app_users.id> } or
 * { "<source username>": { "email": "...", "name": "..." } } to create a new Sales account.
 * Run once without --map to get a template.
 *
 * Ids are kept, so the target CRM tables must be empty.
 */
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import mysql, { type Connection } from "mysql2/promise";
import { hashPassword } from "../_core/password";
import { normalizeLeadStatus } from "../../shared/crm";

type Row = Record<string, any>;
type Kind = "user" | "plain" | "bool" | "status";
type Spec = {
  src: string;
  dst: string;
  /** [source column, destination column, kind] */
  cols: Array<[string, string, Kind?]>;
  /** Extra destination columns computed from the whole source row. */
  extra?: (row: Row) => Row;
};

/** Spreadsheet-era columns with no home of their own: kept as JSON on the lead. */
const LEGACY_LEAD_COLUMNS = [
  "creator_provenance",
  "raw_mode",
  "raw_priority",
  "legacy_created_date",
  "raw_created_date",
  "legacy_first_followup_date",
  "raw_first_followup",
  "legacy_second_followup_date",
  "raw_second_followup",
  "raw_course_fee",
  "raw_paid",
  "raw_due",
  "raw_due_clear",
  "raw_updated_at",
  "raw_unassigned_owner",
  "source_review",
  "original_source_records",
];

export const SPECS: Spec[] = [
  {
    src: "courses",
    dst: "crm_courses",
    cols: [
      ["id", "id"],
      ["name", "name"],
      ["code", "code"],
      ["category", "category"],
      ["default_fee_bdt", "defaultFee"],
      ["duration", "duration"],
      ["total_classes", "totalClasses"],
      ["class_schedule", "classSchedule"],
      ["mode_available", "modeAvailable"],
      ["offer_fee_bdt", "offerFee"],
      ["batch_info", "batchInfo"],
      ["description", "description"],
      ["is_active", "isActive", "bool"],
      ["created_at", "createdAt"],
    ],
  },
  {
    src: "leads",
    dst: "crm_leads",
    cols: [
      ["id", "id"],
      ["external_lead_id", "externalLeadId"],
      ["created_by_user_id", "createdById", "user"],
      ["assigned_to_user_id", "assignedToId", "user"],
      ["name", "name"],
      ["raw_phone", "rawPhone"],
      ["normalized_phone", "normalizedPhone"],
      ["whatsapp_username", "whatsappUsername"],
      ["whatsapp_opt_in", "whatsappOptIn", "bool"],
      ["whatsapp_opted_out_at", "whatsappOptedOutAt"],
      ["whatsapp_last_inbound_at", "whatsappLastInboundAt"],
      ["address", "address"],
      ["lead_source", "leadSource"],
      ["course_id", "courseId"],
      ["course_name", "courseName"],
      ["lead_type", "leadType"],
      ["mode", "mode"],
      ["status", "status", "status"],
      ["priority", "priority"],
      ["next_followup_at", "nextFollowupAt"],
      ["call_attempts", "callAttempts"],
      ["course_fee_bdt", "courseFee"],
      ["discount_bdt", "discount"],
      ["opening_paid_bdt", "openingPaid"],
      ["paid_bdt", "paid"],
      ["due_bdt", "due"],
      ["batch_name", "batchName"],
      ["needs_review", "needsReview", "bool"],
      ["review_reasons_json", "reviewReasonsJson"],
      ["is_imported", "isImported", "bool"],
      ["has_legacy_untracked_history", "hasLegacyUntrackedHistory", "bool"],
      ["legacy_conversation_notes", "legacyConversationNotes"],
      ["is_archived", "isArchived", "bool"],
      ["archived_at", "archivedAt"],
      ["archived_by_user_id", "archivedById", "user"],
      ["version", "version"],
      ["last_meaningful_updated_at", "lastMeaningfulUpdatedAt"],
      ["created_at", "createdAt"],
      ["updated_at", "updatedAt"],
    ],
    extra: row => {
      const legacy: Row = {};
      for (const key of LEGACY_LEAD_COLUMNS)
        if (row[key] != null && row[key] !== "") legacy[key] = row[key];
      return {
        legacyJson: Object.keys(legacy).length ? JSON.stringify(legacy) : null,
      };
    },
  },
  {
    src: "lead_notes",
    dst: "crm_lead_notes",
    cols: [
      ["id", "id"],
      ["lead_id", "leadId"],
      ["author_user_id", "authorId", "user"],
      ["assigned_executive_id_at_time", "ownerIdAtTime", "user"],
      ["body", "body"],
      ["is_legacy_imported", "isLegacyImported", "bool"],
      ["created_at", "createdAt"],
    ],
  },
  {
    src: "follow_ups",
    dst: "crm_follow_ups",
    cols: [
      ["id", "id"],
      ["lead_id", "leadId"],
      ["scheduled_by_user_id", "scheduledById", "user"],
      ["assigned_executive_id", "assignedToId", "user"],
      ["due_at", "dueAt"],
      ["follow_up_type", "type"],
      ["note", "note"],
      ["status", "status"],
      ["completed_at", "completedAt"],
      ["completed_by_user_id", "completedById", "user"],
      ["created_at", "createdAt"],
    ],
  },
  {
    src: "call_attempts",
    dst: "crm_calls",
    cols: [
      ["id", "id"],
      ["lead_id", "leadId"],
      ["actor_user_id", "actorId", "user"],
      ["assigned_executive_id_at_time", "ownerIdAtTime", "user"],
      ["outcome", "outcome"],
      ["duration_seconds", "durationSeconds"],
      ["note", "note"],
      ["attempted_at", "attemptedAt"],
    ],
  },
  {
    src: "lead_transfers",
    dst: "crm_transfers",
    cols: [
      ["id", "id"],
      ["lead_id", "leadId"],
      ["from_user_id", "fromId", "user"],
      ["to_user_id", "toId", "user"],
      ["actor_user_id", "actorId", "user"],
      ["note", "note"],
      ["transferred_at", "transferredAt"],
      ["seen_by_recipient_at", "seenByRecipientAt"],
    ],
  },
  {
    src: "enrollments",
    dst: "crm_enrollments",
    cols: [
      ["id", "id"],
      ["lead_id", "leadId"],
      ["enrolled_by_user_id", "enrolledById", "user"],
      ["credited_executive_id", "creditedToId", "user"],
      ["course_name", "courseName"],
      ["batch_name", "batchName"],
      ["mode", "mode"],
      ["agreed_fee_bdt", "agreedFee"],
      ["discount_bdt", "discount"],
      ["financials_pending_review", "financialsPendingReview", "bool"],
      ["status", "status"],
      ["reversed_at", "reversedAt"],
      ["reversed_by_user_id", "reversedById", "user"],
      ["reversal_reason", "reversalReason"],
      ["is_legacy_imported", "isLegacyImported", "bool"],
      ["enrolled_at", "enrolledAt"],
      ["created_at", "createdAt"],
    ],
  },
  {
    src: "payments",
    dst: "crm_payments",
    cols: [
      ["id", "id"],
      ["lead_id", "leadId"],
      ["enrollment_id", "enrollmentId"],
      ["recorded_by_user_id", "recordedById", "user"],
      ["credited_executive_id", "creditedToId", "user"],
      ["entry_type", "entryType"],
      ["amount_bdt", "amount"],
      ["method", "method"],
      ["reference_no", "referenceNo"],
      ["note", "note"],
      ["paid_at", "paidAt"],
      ["created_at", "createdAt"],
    ],
  },
  {
    src: "activity_events",
    dst: "crm_activity",
    cols: [
      ["id", "id"],
      ["external_event_id", "externalEventId"],
      ["lead_id", "leadId"],
      ["actor_user_id", "actorId", "user"],
      ["attributed_executive_id", "creditedToId", "user"],
      ["event_type", "eventType"],
      ["is_creation_only", "isCreationOnly", "bool"],
      ["status_changed", "statusChanged", "bool"],
      ["previous_status", "previousStatus"],
      ["new_status", "newStatus"],
      ["fields_changed_json", "fieldsChangedJson"],
      ["before_values_json", "beforeJson"],
      ["after_values_json", "afterJson"],
      ["summary", "summary"],
      ["import_provenance", "importProvenance"],
      ["occurred_at", "occurredAt"],
    ],
  },
  {
    src: "user_presence_logs",
    dst: "crm_presence",
    cols: [
      ["id", "id"],
      ["user_id", "userId", "user"],
      ["session_id", "sessionId"],
      ["online_at", "onlineAt"],
      ["last_active_at", "lastActiveAt"],
      ["offline_at", "offlineAt"],
    ],
  },
  {
    src: "staff_messages",
    dst: "crm_messages",
    cols: [
      ["id", "id"],
      ["sender_user_id", "senderId", "user"],
      ["target_type", "target"],
      ["recipient_user_id", "recipientId", "user"],
      ["title", "title"],
      ["body", "body"],
      ["priority", "priority"],
      ["created_at", "createdAt"],
    ],
  },
  {
    src: "staff_message_reads",
    dst: "crm_message_reads",
    cols: [
      ["message_id", "messageId"],
      ["user_id", "userId", "user"],
      ["read_at", "readAt"],
    ],
  },
  {
    src: "whatsapp_templates",
    dst: "crm_wa_templates",
    cols: [
      ["id", "id"],
      ["name", "name"],
      ["display_name", "displayName"],
      ["language_code", "languageCode"],
      ["category", "category"],
      ["body_preview", "bodyPreview"],
      ["variable_names_json", "variableNamesJson"],
      ["approval_status", "approvalStatus"],
      ["is_active", "isActive", "bool"],
      ["created_at", "createdAt"],
      ["updated_at", "updatedAt"],
    ],
  },
  {
    src: "whatsapp_bulk_batches",
    dst: "crm_wa_batches",
    cols: [
      ["id", "id"],
      ["actor_user_id", "actorId", "user"],
      ["idempotency_key", "idempotencyKey"],
      ["send_mode", "sendMode"],
      ["message_body", "messageBody"],
      ["template_id", "templateId"],
      ["template_name", "templateName"],
      ["fallback_template_id", "fallbackTemplateId"],
      ["template_params_json", "templateParamsJson"],
      ["requested_count", "requestedCount"],
      ["accepted_count", "acceptedCount"],
      ["skipped_count", "skippedCount"],
      ["failed_count", "failedCount"],
      ["status", "status"],
      ["created_at", "createdAt"],
      ["completed_at", "completedAt"],
    ],
  },
  {
    src: "whatsapp_bulk_recipients",
    dst: "crm_wa_recipients",
    cols: [
      ["id", "id"],
      ["batch_id", "batchId"],
      ["requested_lead_id", "requestedLeadId"],
      ["lead_id", "leadId"],
      ["normalized_phone_e164", "phoneE164"],
      ["dedup_phone_key", "dedupPhoneKey"],
      ["delivery_channel", "deliveryChannel"],
      ["rendered_message", "renderedMessage"],
      ["status", "status"],
      ["skip_reason", "skipReason"],
      ["error_code", "errorCode"],
      ["error_message", "errorMessage"],
      ["provider_message_id", "providerMessageId"],
      ["accepted_at", "acceptedAt"],
      ["delivered_at", "deliveredAt"],
      ["read_at", "readAt"],
      ["created_at", "createdAt"],
      ["updated_at", "updatedAt"],
    ],
  },
];

export type StaffMapEntry = number | { email: string; name?: string };
export type ImportOptions = {
  sourceUrl: string;
  targetUrl: string;
  map?: Record<string, StaffMapEntry>;
  commit?: boolean;
  log?: (line: string) => void;
};

export type ImportReport = {
  committed: boolean;
  unmapped: Array<{
    username: string;
    name: string;
    role: string;
    email: string | null;
  }>;
  created: Array<{ username: string; email: string; password: string }>;
  tables: Array<{ table: string; source: number; target: number }>;
  money: {
    source: { paid: number; due: number };
    target: { paid: number; due: number };
  };
  problems: string[];
};

const STATUS_DEFAULT = "New Lead";

/** MySQL connection that reads and writes datetimes as UTC text, untouched. */
function connect(url: string) {
  return mysql.createConnection({ uri: url, dateStrings: true, timezone: "Z" });
}

async function tableExists(conn: Connection, name: string) {
  const [rows] = await conn.query<any[]>("SHOW TABLES LIKE ?", [name]);
  return rows.length > 0;
}

export async function importCrm(options: ImportOptions): Promise<ImportReport> {
  const log = options.log ?? (() => {});
  const source = await connect(options.sourceUrl);
  const target = await connect(options.targetUrl);
  const report: ImportReport = {
    committed: false,
    unmapped: [],
    created: [],
    tables: [],
    money: { source: { paid: 0, due: 0 }, target: { paid: 0, due: 0 } },
    problems: [],
  };
  try {
    await target.query("SET time_zone = '+00:00'");
    const [existing] = await target.query<any[]>(
      "SELECT COUNT(*) AS n FROM crm_leads"
    );
    if (Number(existing[0].n) > 0)
      throw new Error(
        "crm_leads already has rows. The import keeps the original ids, so it needs empty CRM tables."
      );

    // Everything below (including new accounts) is one transaction. Never run DDL inside it:
    // ALTER/CREATE statements commit implicitly and would turn a dry run into a real import.
    await target.beginTransaction();

    // ---- staff: source user id -> app_users.id
    const [users] = await source.query<any[]>(
      "SELECT id, username, display_name, email, role, is_active FROM users ORDER BY id"
    );
    const map = options.map ?? {};
    const userMap = new Map<number, number>();
    const [appUsers] = await target.query<any[]>(
      "SELECT id, email FROM app_users"
    );
    const validIds = new Set(appUsers.map(u => Number(u.id)));
    for (const user of users) {
      const entry = map[user.username];
      if (typeof entry === "number") {
        if (!validIds.has(entry))
          report.problems.push(
            `${user.username}: app_users id ${entry} does not exist`
          );
        else userMap.set(Number(user.id), entry);
      } else if (entry && typeof entry === "object") {
        // Create a Sales account for them (or reuse one with that email).
        const email = entry.email.trim().toLowerCase();
        const found = appUsers.find(
          u => String(u.email).toLowerCase() === email
        );
        if (found) userMap.set(Number(user.id), Number(found.id));
        else {
          const password = randomBytes(9).toString("base64url");
          report.created.push({ username: user.username, email, password });
          const [res] = await target.query<any>(
            "INSERT INTO app_users (name, email, passwordHash, role, isActive) VALUES (?, ?, ?, 'sales', 1)",
            [
              entry.name || user.display_name,
              email,
              await hashPassword(password),
            ]
          );
          userMap.set(Number(user.id), Number(res.insertId));
          validIds.add(Number(res.insertId));
        }
      } else {
        report.unmapped.push({
          username: user.username,
          name: user.display_name,
          role: user.role,
          email: user.email,
        });
      }
    }
    if (report.unmapped.length || report.problems.length) {
      await target.rollback();
      report.created = [];
      return report;
    }

    await target.query("SET FOREIGN_KEY_CHECKS = 0");
    const remap = (id: any) =>
      id == null ? null : (userMap.get(Number(id)) ?? null);

    for (const spec of SPECS) {
      if (!(await tableExists(source, spec.src))) {
        log(`skip ${spec.src} (not in the source database)`);
        continue;
      }
      const [rows] = await source.query<any[]>(
        `SELECT * FROM \`${spec.src}\` ORDER BY 1`
      );
      const dstCols = [...spec.cols.map(c => c[1])];
      const extraCols =
        spec.extra && rows[0] ? Object.keys(spec.extra(rows[0])) : [];
      const allCols = [...dstCols, ...extraCols];
      for (let i = 0; i < rows.length; i += 500) {
        const chunk = rows.slice(i, i + 500).map(row => {
          const values = spec.cols.map(([from, , kind]) => {
            let value = row[from];
            if (value === undefined) value = null;
            if (kind === "user") return remap(value);
            if (kind === "status")
              return value
                ? normalizeLeadStatus(String(value))
                : STATUS_DEFAULT;
            if (kind === "bool")
              return value == null ? null : Number(value) ? 1 : 0;
            return value;
          });
          const extra = spec.extra ? spec.extra(row) : {};
          return [...values, ...extraCols.map(c => extra[c] ?? null)];
        });
        if (!chunk.length) continue;
        await target.query(
          `INSERT INTO \`${spec.dst}\` (${allCols.map(c => `\`${c}\``).join(", ")}) VALUES ?`,
          [chunk]
        );
      }
      log(`${spec.src} -> ${spec.dst}: ${rows.length}`);
    }
    await target.query("SET FOREIGN_KEY_CHECKS = 1");

    // ---- reconcile
    for (const spec of SPECS) {
      if (!(await tableExists(source, spec.src))) continue;
      const [[s]] = await source.query<any[]>(
        `SELECT COUNT(*) AS n FROM \`${spec.src}\``
      );
      const [[t]] = await target.query<any[]>(
        `SELECT COUNT(*) AS n FROM \`${spec.dst}\``
      );
      report.tables.push({
        table: spec.src,
        source: Number(s.n),
        target: Number(t.n),
      });
      if (Number(s.n) !== Number(t.n))
        report.problems.push(
          `${spec.src}: ${s.n} source rows but ${t.n} imported`
        );
    }
    const [[sm]] = await source.query<any[]>(
      "SELECT COALESCE(SUM(paid_bdt),0) AS paid, COALESCE(SUM(due_bdt),0) AS due FROM leads"
    );
    const [[tm]] = await target.query<any[]>(
      "SELECT COALESCE(SUM(paid),0) AS paid, COALESCE(SUM(due),0) AS due FROM crm_leads"
    );
    report.money = {
      source: { paid: Number(sm.paid), due: Number(sm.due) },
      target: { paid: Number(tm.paid), due: Number(tm.due) },
    };
    if (
      report.money.source.paid !== report.money.target.paid ||
      report.money.source.due !== report.money.target.due
    )
      report.problems.push(
        "Paid or due totals differ between source and target"
      );

    if (options.commit && !report.problems.length) {
      await target.commit();
      report.committed = true;
    } else {
      await target.rollback();
      report.created = [];
    }
    return report;
  } catch (error) {
    await target.rollback().catch(() => {});
    throw error;
  } finally {
    await source.end();
    await target.end();
  }
}

// ---- command line
if (process.argv[1]?.endsWith("importCrm.ts")) {
  const args = process.argv.slice(2);
  const arg = (name: string) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const sourceUrl = arg("--source");
  const targetUrl = process.env.DATABASE_URL;
  if (!sourceUrl || !targetUrl) {
    console.error(
      "Usage: importCrm.ts --source mysql://user:pass@host/db [--map users.json] [--commit]"
    );
    console.error("DATABASE_URL must point at this system's database.");
    process.exit(1);
  }
  const mapFile = arg("--map");
  importCrm({
    sourceUrl,
    targetUrl,
    map: mapFile ? JSON.parse(readFileSync(mapFile, "utf8")) : undefined,
    commit: args.includes("--commit"),
    log: line => console.log(line),
  })
    .then(report => {
      if (report.unmapped.length) {
        console.log(
          "\nMap these staff members to accounts here, then run again with --map."
        );
        console.log(
          'Use an app_users id for an existing account, or { "email": "..." } to create a Sales account:\n'
        );
        console.log(
          JSON.stringify(
            Object.fromEntries(
              report.unmapped.map(u => [
                u.username,
                { email: u.email ?? "", name: u.name },
              ])
            ),
            null,
            2
          )
        );
        process.exit(2);
      }
      console.log("\nTable             source  imported");
      for (const t of report.tables)
        console.log(
          `${t.table.padEnd(26)}${String(t.source).padStart(6)}${String(t.target).padStart(9)}`
        );
      console.log(
        `\nPaid  source ${report.money.source.paid}  imported ${report.money.target.paid}`
      );
      console.log(
        `Due   source ${report.money.source.due}  imported ${report.money.target.due}`
      );
      for (const p of report.problems) console.log(`PROBLEM: ${p}`);
      if (report.created.length) {
        console.log(
          "\nNew Sales accounts (share these passwords privately; they are shown once):"
        );
        for (const c of report.created)
          console.log(`  ${c.email}  ${c.password}`);
      }
      console.log(
        report.committed
          ? "\nCommitted."
          : "\nDry run only: nothing was written. Add --commit to import."
      );
      process.exit(report.problems.length ? 1 : 0);
    })
    .catch(error => {
      console.error(error);
      process.exit(1);
    });
}
