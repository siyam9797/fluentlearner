/** Sales CRM vocabulary shared by the server and the admin screens (ported from Lead_Management_Sass). */
export const LEAD_STATUSES = [
  "New Lead",
  "Connected",
  "No Answer",
  "Busy – Callback Requested",
  "Demo Class Offered",
  "Mentor Meeting Requested",
  "Payment Promised",
  "Paid Class Shared",
  "Follow Up",
  "Plans to Join Next Batch",
  "Enrolled",
  "Not Interested",
  "Wrong Lead",
  "Cancelled",
] as const;

export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const TERMINAL_INACTIVE_STATUSES = [
  "Enrolled",
  "Not Interested",
  "Wrong Lead",
  "Cancelled",
] as const;

export const NON_CONNECTED_LEAD_STATUSES = [
  "New Lead",
  "No Answer",
  "Busy – Callback Requested",
  "Wrong Lead",
  "Cancelled",
] as const;

export const CONNECTED_PIPELINE_STATUSES = [
  "Connected",
  "Demo Class Offered",
  "Mentor Meeting Requested",
  "Payment Promised",
  "Paid Class Shared",
  "Follow Up",
  "Plans to Join Next Batch",
  "Enrolled",
  "Not Interested",
] as const;

export const LEAD_TYPES = ["IELTS", "Spoken English", "Immigration"] as const;
export type LeadType = (typeof LEAD_TYPES)[number];

export const LEAD_SOURCES = [
  "Facebook Post (Free Class)",
  "Messenger",
  "WhatsApp 664",
  "WhatsApp 661",
  "WhatsApp 288",
  "Instagram",
  "Website",
  "Referral",
  "Phone Call",
  "Walk-in",
  "Other",
] as const;
export type LeadSource = (typeof LEAD_SOURCES)[number];

export const COURSE_CATEGORIES = [
  "IELTS",
  "Spoken English",
  "Immigration",
  "Other",
] as const;
export type CourseCategory = (typeof COURSE_CATEGORIES)[number];

export const COURSE_MODES_AVAILABLE = ["Online", "Offline", "Both"] as const;
export type CourseModeAvailable = (typeof COURSE_MODES_AVAILABLE)[number];

const LEGACY_STATUS_LOOKUP: Record<string, LeadStatus> = {
  new: "New Lead",
  "new lead": "New Lead",
  contacted: "Connected",
  connected: "Connected",
  "no answer": "No Answer",
  callback: "No Answer",
  "callback needed": "No Answer",
  busy: "Busy – Callback Requested",
  "busy ache pore call korben": "Busy – Callback Requested",
  "busy - callback requested": "Busy – Callback Requested",
  "busy — callback requested": "Busy – Callback Requested",
  "busy – callback requested": "Busy – Callback Requested",
  "call jaina": "No Answer",
  "call could not connect": "No Answer",
  interested: "Connected",
  "mid interested": "Connected",
  "highly interested": "Connected",
  "demo scheduled": "Demo Class Offered",
  "demo offer": "Demo Class Offered",
  "demo offered": "Demo Class Offered",
  "demo class offered": "Demo Class Offered",
  "mentor meeting": "Mentor Meeting Requested",
  "meeting request with mentor": "Mentor Meeting Requested",
  "mentor meeting requested": "Mentor Meeting Requested",
  "payment korben": "Payment Promised",
  "payment korbe": "Payment Promised",
  "payment promised": "Payment Promised",
  "paid class details shared": "Paid Class Shared",
  "paid class shared": "Paid Class Shared",
  "follow-up": "Follow Up",
  followup: "Follow Up",
  "follow up": "Follow Up",
  "follow up next month": "Follow Up",
  "next month": "Follow Up",
  "next batch korben": "Plans to Join Next Batch",
  "plans to join next batch": "Plans to Join Next Batch",
  enrolled: "Enrolled",
  "not interested": "Not Interested",
  "wrong lead": "Wrong Lead",
  "wrong number": "Cancelled",
  "fake call": "Cancelled",
  cancel: "Cancelled",
  canceled: "Cancelled",
  cancelled: "Cancelled",
};

export function isConnectedPipelineStatus(
  raw: string | null | undefined
): boolean {
  const canon = normalizeLeadStatus(raw);
  return (CONNECTED_PIPELINE_STATUSES as readonly string[]).includes(canon);
}

function canonicalStatusKey(raw: string): string {
  return raw.trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * Attempts to resolve a canonical or known legacy lead status string.
 * Returns `null` when `raw` is empty or not a recognized status/alias.
 */
export function tryNormalizeLeadStatus(
  raw: string | null | undefined
): LeadStatus | null {
  if (raw === null || raw === undefined) return null;
  const key = canonicalStatusKey(String(raw));
  if (!key) return null;
  return LEGACY_STATUS_LOOKUP[key] ?? null;
}

/**
 * Normalizes any status value (including legacy DB/API/workbook strings) to one of the
 * supported canonical English lead statuses, falling back to `'New Lead'` when blank/unknown.
 */
export function normalizeLeadStatus(
  raw: string | null | undefined
): LeadStatus {
  return tryNormalizeLeadStatus(raw) ?? "New Lead";
}

/**
 * Returns true if the pre-normalized status string was one of the two legacy next-month statuses
 * (`'Next Month'` or `'Follow Up Next Month'`).
 */
export function isLegacyNextMonthStatusInput(
  rawStatus: string | null | undefined
): boolean {
  if (rawStatus === null || rawStatus === undefined) return false;
  const key = canonicalStatusKey(String(rawStatus));
  return key === "next month" || key === "follow up next month";
}

/**
 * Inspects the raw status BEFORE normalization to determine whether a lead should default to a
 * 1st-of-next-month 10:00 AM Asia/Dhaka reminder when neither an existing nor an explicit date exists.
 * - True for legacy `'Next Month'` and `'Follow Up Next Month'` (which normalize to `'Follow Up'`).
 * - True for `'Plans to Join Next Batch'` (and legacy `'Next Batch Korben'`).
 * - False for ordinary `'Follow Up'` (where the executive selects the date manually).
 */
export function requiresDefaultNextMonthFollowup(
  rawStatus: string | null | undefined,
  normalizedStatus?: LeadStatus
): boolean {
  if (isLegacyNextMonthStatusInput(rawStatus)) {
    return true;
  }
  const resolved = normalizedStatus ?? tryNormalizeLeadStatus(rawStatus);
  return resolved === "Plans to Join Next Batch";
}

export const LEAD_PRIORITIES = [
  "Highly interested",
  "Mid interested",
  "Low interested",
] as const;

export type LeadPriority = (typeof LEAD_PRIORITIES)[number];

/**
 * Converts the old interest-as-status values into the equivalent priority.
 * This keeps legacy API/workbook inputs from losing their buying-intent signal
 * after those values were removed from the status workflow.
 */
export function inferLeadPriorityFromLegacyStatus(
  raw: string | null | undefined
): LeadPriority | null {
  if (raw === null || raw === undefined) return null;
  const key = canonicalStatusKey(String(raw));
  if (key === "highly interested") return "Highly interested";
  if (key === "mid interested" || key === "interested") return "Mid interested";
  return null;
}

export const LEAD_MODES = ["Online", "Offline", "Undecided"] as const;

export type LeadMode = (typeof LEAD_MODES)[number];

export const CALL_OUTCOMES = [
  "CONNECTED",
  "NO_ANSWER",
  "BUSY",
  "SWITCHED_OFF",
  "WRONG_NUMBER",
  "CALLBACK_REQUESTED",
  "VOICEMAIL",
] as const;

export type CallOutcome = (typeof CALL_OUTCOMES)[number];

export const FOLLOW_UP_TYPES = [
  "CALLBACK",
  "DEMO",
  "MENTOR_MEETING",
  "PAYMENT_DUE",
  "GENERAL",
] as const;

export type FollowUpType = (typeof FOLLOW_UP_TYPES)[number];

export const PAYMENT_METHODS = [
  "CASH",
  "BKASH",
  "NAGAD",
  "ROCKET",
  "BANK_TRANSFER",
  "CARD",
  "OTHER",
] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_ENTRY_TYPES = ["PAYMENT", "REFUND", "ADJUSTMENT"] as const;
export type PaymentEntryType = (typeof PAYMENT_ENTRY_TYPES)[number];

export const DEFAULT_COURSES = [
  {
    name: "Basic to IELTS",
    code: "BASIC-IELTS",
    category: "IELTS",
    defaultFeeBdt: 10000,
  },
  {
    name: "Basic to IELTS (Online)",
    code: "BASIC-IELTS-ON",
    category: "IELTS",
    defaultFeeBdt: 8500,
  },
  {
    name: "Basic to IELTS (Offline)",
    code: "BASIC-IELTS-OFF",
    category: "IELTS",
    defaultFeeBdt: 10000,
  },
  {
    name: "IELTS VIP",
    code: "IELTS-VIP",
    category: "IELTS",
    defaultFeeBdt: 8500,
  },
  {
    name: "IELTS VIP (Online)",
    code: "IELTS-VIP-ON",
    category: "IELTS",
    defaultFeeBdt: 6500,
  },
  {
    name: "IELTS VIP (Offline)",
    code: "IELTS-VIP-OFF",
    category: "IELTS",
    defaultFeeBdt: 8500,
  },
  {
    name: "IELTS Speaking (Premium)",
    code: "IELTS-SPK-PREM",
    category: "IELTS",
    defaultFeeBdt: 3000,
  },
  {
    name: "IELTS Speaking",
    code: "IELTS-SPK",
    category: "IELTS",
    defaultFeeBdt: 2500,
  },
  {
    name: "IELTS Speaking (1-to-1)",
    code: "IELTS-SPK-1TO1",
    category: "IELTS",
    defaultFeeBdt: 5000,
  },
  {
    name: "One-to-One IELTS / Speaking",
    code: "ONE-TO-ONE",
    category: "IELTS",
    defaultFeeBdt: 12000,
  },
  {
    name: "Spoken English",
    code: "SPOKEN",
    category: "Spoken English",
    defaultFeeBdt: 4000,
  },
  {
    name: "Spoken English (Online)",
    code: "SPOKEN-ON",
    category: "Spoken English",
    defaultFeeBdt: 3500,
  },
  {
    name: "Spoken English (Offline)",
    code: "SPOKEN-OFF",
    category: "Spoken English",
    defaultFeeBdt: 6000,
  },
  {
    name: "Spoken 3 Months",
    code: "SPOKEN-3M",
    category: "Spoken English",
    defaultFeeBdt: 4500,
  },
  {
    name: "1 Month IELTS",
    code: "IELTS-1M",
    category: "IELTS",
    defaultFeeBdt: 4000,
  },
  {
    name: "2 Months IELTS",
    code: "IELTS-2M",
    category: "IELTS",
    defaultFeeBdt: 6500,
  },
  {
    name: "3 Months IELTS",
    code: "IELTS-3M",
    category: "IELTS",
    defaultFeeBdt: 8500,
  },
  {
    name: "IELTS Reading & Writing",
    code: "IELTS-RW",
    category: "IELTS",
    defaultFeeBdt: 3000,
  },
  {
    name: "IELTS Mock Test",
    code: "IELTS-MOCK",
    category: "IELTS",
    defaultFeeBdt: 1000,
  },
  {
    name: "Immigration Consultation & Processing",
    code: "IMMIGRATION-GEN",
    category: "Immigration",
    defaultFeeBdt: 15000,
  },
] as const;

/** Names used by the database schema. */
export const CRM_MODES = LEAD_MODES;
export const CRM_PRIORITIES = LEAD_PRIORITIES;
export const CRM_CALL_OUTCOMES = CALL_OUTCOMES;
export const CRM_FOLLOW_UP_TYPES = FOLLOW_UP_TYPES;
export const CRM_PAYMENT_METHODS = PAYMENT_METHODS;
export const CRM_PAYMENT_ENTRY_TYPES = PAYMENT_ENTRY_TYPES;
