import {
  CRM_CALL_OUTCOMES,
  CRM_FOLLOW_UP_TYPES,
  CRM_MODES,
  CRM_PAYMENT_ENTRY_TYPES,
  CRM_PAYMENT_METHODS,
  CRM_PRIORITIES,
} from "../../shared/crm";
import {
  int,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  varchar,
  boolean,
  json,
  decimal,
  uniqueIndex,
  index,
} from "drizzle-orm/mysql-core";

export const USER_ROLES = [
  "super_admin",
  "admin",
  "marketing",
  "sales",
  "staff",
  "mentor",
  "student",
] as const;

/**
 * Core user table backing auth flow.
 */
export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", USER_ROLES).default("student").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

/**
 * App-owned users for email/password authentication.
 * This runs beside the legacy OAuth users table during migration.
 */
export const appUsers = mysqlTable("app_users", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 255 }),
  email: varchar("email", { length: 320 }).notNull().unique(),
  passwordHash: text("passwordHash").notNull(),
  avatarUrl: text("avatarUrl"),
  targetBand: varchar("targetBand", { length: 8 }),
  role: mysqlEnum("role", USER_ROLES).default("student").notNull(),
  isActive: boolean("isActive").default(true).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn"),
});

export type AppUser = typeof appUsers.$inferSelect;
export type InsertAppUser = typeof appUsers.$inferInsert;

/**
 * Courses table — admin-managed courses
 * Admin can CRUD all fields from the dashboard
 */
export const courses = mysqlTable("courses", {
  id: int("id").autoincrement().primaryKey(),
  /** Course name in Bengali */
  name: varchar("name", { length: 255 }).notNull(),
  /** Course name in English (optional) */
  nameEn: varchar("nameEn", { length: 255 }),
  /** Short description / tagline */
  shortDescription: text("shortDescription"),
  /** Full description (supports markdown) */
  description: text("description"),
  /** Course thumbnail/cover image URL (S3) */
  imageUrl: text("imageUrl"),
  /** Course duration text e.g. "2 মাস" */
  duration: varchar("duration", { length: 100 }),
  /** Original price (before discount) e.g. "৳12,000" */
  originalPrice: varchar("originalPrice", { length: 50 }),
  /** Current/discounted price e.g. "৳8,500" */
  price: varchar("price", { length: 50 }),
  /** Regular discount price: shown when no special offer is running, with the original struck through */
  regularPrice: varchar("regularPrice", { length: 50 }),
  /** When the special offer price ends; the course page counts down to it */
  offerEndsAt: timestamp("offerEndsAt"),
  /** Badge text e.g. "Most Popular", "New", "Trending" */
  badge: varchar("badge", { length: 50 }),
  /** Badge color class for styling */
  badgeColor: varchar("badgeColor", { length: 50 }),
  /** Course type/category */
  category: mysqlEnum("category", [
    "ielts",
    "spoken",
    "grammar",
    "study-abroad",
    "other",
  ])
    .default("ielts")
    .notNull(),
  /** Course level */
  level: mysqlEnum("level", ["beginner", "intermediate", "advanced", "all"])
    .default("all")
    .notNull(),
  /** Key features as JSON array of strings */
  features: json("features").$type<string[]>(),
  /** What students will learn — JSON array */
  learningOutcomes: json("learningOutcomes").$type<string[]>(),
  /** Course schedule/timing info */
  schedule: text("schedule"),
  /** Maximum batch size */
  maxStudents: int("maxStudents"),
  /** Current enrolled count */
  enrolledCount: int("enrolledCount").default(0),
  /** Rich text full description (HTML/Bengali) */
  fullDescription: text("fullDescription"),
  /** Curriculum/Syllabus as JSON — array of {title, content} modules */
  curriculum: json("curriculum").$type<{ title: string; content: string }[]>(),
  /** Target audience description */
  targetAudience: text("targetAudience"),
  /** Instructor name */
  instructorName: varchar("instructorName", { length: 255 }),
  /** Instructor bio */
  instructorBio: text("instructorBio"),
  /** Instructor photo URL */
  instructorPhoto: text("instructorPhoto"),
  /** Course-specific FAQ as JSON — array of {question, answer} */
  courseFaq: json("courseFaq").$type<{ question: string; answer: string }[]>(),
  /** Introduction video URL (YouTube embed) */
  videoUrl: text("videoUrl"),
  /** URL-friendly slug for course detail page */
  slug: varchar("slug", { length: 255 }),
  /** WhatsApp enrollment message template */
  enrollMessage: text("enrollMessage"),
  /** Display order (lower = first) */
  sortOrder: int("sortOrder").default(0),
  /** Whether course is visible on public page */
  isActive: boolean("isActive").default(true),
  /** Whether course is featured on home page */
  isFeatured: boolean("isFeatured").default(false),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Course = typeof courses.$inferSelect;
export type InsertCourse = typeof courses.$inferInsert;

/**
 * Success Stories table — admin-managed achievement gallery
 * Admin uploads images and manages student achievements
 */
export const successStories = mysqlTable("success_stories", {
  id: int("id").autoincrement().primaryKey(),
  /** Student name */
  studentName: varchar("studentName", { length: 255 }).notNull(),
  /** Achievement image URL (S3) — the main visual */
  imageUrl: text("imageUrl").notNull(),
  /** Thumbnail URL (S3) — smaller version for grid */
  thumbnailUrl: text("thumbnailUrl"),
  /** IELTS band score achieved (e.g. 7.5) */
  bandScore: varchar("bandScore", { length: 10 }),
  /** Course taken */
  courseName: varchar("courseName", { length: 255 }),
  /** Student testimonial/quote */
  testimonial: text("testimonial"),
  /** Category of achievement */
  category: mysqlEnum("storyCategory", [
    "ielts-score",
    "visa-success",
    "university-admission",
    "spoken-english",
    "other",
  ])
    .default("ielts-score")
    .notNull(),
  /** Date of achievement */
  achievementDate: varchar("achievementDate", { length: 50 }),
  /** Display order */
  sortOrder: int("sortOrder").default(0),
  /** Whether visible on public page */
  isActive: boolean("isActive").default(true),
  /** Whether featured/pinned */
  isFeatured: boolean("isFeatured").default(false),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type SuccessStory = typeof successStories.$inferSelect;
export type InsertSuccessStory = typeof successStories.$inferInsert;

/**
 * Batches table — admin-managed course batches
 * Each batch has a name, start date, capacity, and linked course
 */
export const batches = mysqlTable("batches", {
  id: int("id").autoincrement().primaryKey(),
  /** Batch name e.g. "মার্চ ২০২৬ ব্যাচ" */
  name: varchar("name", { length: 255 }).notNull(),
  /** Linked course ID (optional — can be general batch) */
  courseId: int("courseId"),
  /** Batch start date */
  startDate: varchar("startDate", { length: 50 }),
  /** Maximum capacity */
  maxCapacity: int("maxCapacity").default(30),
  /** Current enrolled count */
  currentCount: int("currentCount").default(0),
  /** Whether batch is accepting enrollments */
  isOpen: boolean("isOpen").default(true),
  /** Whether batch is visible */
  isActive: boolean("isActive").default(true),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Batch = typeof batches.$inferSelect;
export type InsertBatch = typeof batches.$inferInsert;

/**
 * Payment Settings table — admin-configurable payment methods
 * Admin can add/edit bKash, Nagad, Rocket numbers and instructions
 */
export const paymentSettings = mysqlTable("payment_settings", {
  id: int("id").autoincrement().primaryKey(),
  /** Payment method name e.g. "bKash", "Nagad", "Rocket", "Bank Transfer" */
  methodName: varchar("methodName", { length: 100 }).notNull(),
  /** Account type: Personal / Agent / Merchant */
  accountType: varchar("accountType", { length: 50 }),
  /** Account number e.g. "01729879855" */
  accountNumber: varchar("accountNumber", { length: 50 }).notNull(),
  /** Account holder name */
  accountHolder: varchar("accountHolder", { length: 255 }),
  /** Payment instructions (markdown supported) */
  instructions: text("instructions"),
  /** Icon/logo URL */
  iconUrl: text("iconUrl"),
  /** QR code image URL (S3) */
  qrCodeUrl: text("qrCodeUrl"),
  /** Display order */
  sortOrder: int("sortOrder").default(0),
  /** Whether this method is active */
  isActive: boolean("isActive").default(true),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type PaymentSetting = typeof paymentSettings.$inferSelect;
export type InsertPaymentSetting = typeof paymentSettings.$inferInsert;

/**
 * Enrollments table — student enrollment submissions
 * Students submit enrollment form → admin verifies → assigns batch + student ID
 */
export const enrollments = mysqlTable("enrollments", {
  id: int("id").autoincrement().primaryKey(),
  /** Student's full name */
  studentName: varchar("studentName", { length: 255 }).notNull(),
  /** Student's mobile/WhatsApp number */
  studentMobile: varchar("studentMobile", { length: 20 }).notNull(),
  /** Student's email (optional) */
  studentEmail: varchar("studentEmail", { length: 320 }),
  /** Selected course ID */
  courseId: int("courseId").notNull(),
  /** Selected batch ID (optional — admin can assign later) */
  batchId: int("batchId"),
  /** Payment method used e.g. "bKash", "Nagad" */
  paymentMethod: varchar("paymentMethod", { length: 100 }).notNull(),
  /** Payment account number (sender's number) */
  paymentAccountNumber: varchar("paymentAccountNumber", {
    length: 50,
  }).notNull(),
  /** Transaction ID from payment */
  transactionId: varchar("transactionId", { length: 100 }).notNull(),
  /** Payment amount in BDT */
  paymentAmount: varchar("paymentAmount", { length: 50 }).notNull(),
  /** Payment screenshot URL (S3) — optional proof */
  paymentScreenshotUrl: text("paymentScreenshotUrl"),
  /** Enrollment status */
  status: mysqlEnum("enrollmentStatus", [
    "pending",
    "verified",
    "rejected",
    "refunded",
  ])
    .default("pending")
    .notNull(),
  /** Admin-assigned student ID / roll number */
  studentId: varchar("studentId", { length: 50 }),
  /** Admin notes */
  adminNotes: text("adminNotes"),
  /** Rejection reason (if rejected) */
  rejectionReason: text("rejectionReason"),
  /** Verified at timestamp */
  verifiedAt: timestamp("verifiedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Enrollment = typeof enrollments.$inferSelect;
export type InsertEnrollment = typeof enrollments.$inferInsert;

/** Files and links published globally or to one admin-managed batch. */
export const learningResources = mysqlTable(
  "learning_resources",
  {
    id: int("id").autoincrement().primaryKey(),
    title: varchar("title", { length: 255 }).notNull(),
    description: text("description"),
    batchId: int("batchId"),
    fileUrl: text("fileUrl").notNull(),
    fileName: varchar("fileName", { length: 255 }),
    mimeType: varchar("mimeType", { length: 120 }),
    fileSize: int("fileSize"),
    isActive: boolean("isActive").default(true).notNull(),
    sortOrder: int("sortOrder").default(0).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [index("learning_resources_batch_idx").on(table.batchId)]
);

export type LearningResource = typeof learningResources.$inferSelect;
export type InsertLearningResource = typeof learningResources.$inferInsert;

/** IELTS vocabulary entries managed by Admin and studied in Student Resources. */
export const vocabularyWords = mysqlTable("vocabulary_words", {
  id: int("id").autoincrement().primaryKey(),
  word: varchar("word", { length: 120 }).notNull().unique(),
  partOfSpeech: varchar("partOfSpeech", { length: 50 }).notNull(),
  meaning: text("meaning").notNull(),
  example: text("example").notNull(),
  topic: varchar("topic", { length: 100 }).notNull(),
  isActive: boolean("isActive").default(true).notNull(),
  sortOrder: int("sortOrder").default(0).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type VocabularyWord = typeof vocabularyWords.$inferSelect;
export type InsertVocabularyWord = typeof vocabularyWords.$inferInsert;

/**
 * Site Settings table — admin-editable website content
 * Key-value store for hero, about, contact, footer, social links etc.
 */
export const siteSettings = mysqlTable("site_settings", {
  id: int("id").autoincrement().primaryKey(),
  /** Unique setting key e.g. 'hero_title', 'about_description', 'contact_phone' */
  settingKey: varchar("settingKey", { length: 100 }).notNull().unique(),
  /** Setting value (text/longtext) */
  settingValue: text("settingValue"),
  /** Setting type for UI rendering: text, textarea, image, url */
  settingType: varchar("settingType", { length: 20 }).default("text").notNull(),
  /** Group/section for admin UI organization */
  settingGroup: varchar("settingGroup", { length: 50 })
    .default("general")
    .notNull(),
  /** Display label in Bengali */
  label: varchar("label", { length: 255 }),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type SiteSetting = typeof siteSettings.$inferSelect;
export type InsertSiteSetting = typeof siteSettings.$inferInsert;

// ============================================
// IELTS MOCK TESTS
// ============================================

export const MOCK_MODULES = [
  "reading",
  "listening",
  "writing",
  "speaking",
] as const;
export const MOCK_QUESTION_TYPES = [
  "mcq",
  "tfng",
  "ynng",
  "short_answer",
  "writing",
  "speaking",
  "one_choice",
  "two_choices",
  "three_choices",
  "four_choices",
  "five_choices",
  "matching",
  "matching_features",
  "matching_information",
  "matching_sentence_endings",
  "matching_headings",
  "map_labeling",
  "plan_labeling",
  "visual_labeling",
  "diagram_labeling",
  "form_completion",
  "note_completion",
  "table_completion",
  "flow_chart_completion",
  "summary_completion",
  "sentence_completion",
  "short_answers",
] as const;

/**
 * A full IELTS test (e.g. "Cambridge 18 Test 1") that groups one mock test per module.
 * Created first; its Listening, Reading, Writing and Speaking tests are then filled in one by one.
 */
export const mockTestSets = mysqlTable("mock_test_sets", {
  id: int("id").autoincrement().primaryKey(),
  title: varchar("title", { length: 255 }).notNull(),
  description: text("description"),
  variant: mysqlEnum("variant", ["academic", "general"])
    .default("academic")
    .notNull(),
  series: varchar("series", { length: 50 }),
  bookNumber: int("bookNumber"),
  testNumber: int("testNumber"),
  sortOrder: int("sortOrder").default(0).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type MockTestSet = typeof mockTestSets.$inferSelect;

/** One mock test covers one IELTS module. */
export const mockTests = mysqlTable(
  "mock_tests",
  {
    id: int("id").autoincrement().primaryKey(),
    /** The full test (mock_test_sets) this module belongs to; null for a standalone test. */
    setId: int("setId"),
    title: varchar("title", { length: 255 }).notNull(),
    description: text("description"),
    module: mysqlEnum("module", MOCK_MODULES).notNull(),
    /** Reading band conversion differs between Academic and General Training */
    variant: mysqlEnum("variant", ["academic", "general"])
      .default("academic")
      .notNull(),
    /** Unused: students choose exam or practice per attempt (mock_attempts.mode). Kept so no migration is needed. */
    mode: mysqlEnum("mode", ["exam", "practice"]).default("exam").notNull(),
    /** Time limit in minutes for timed exam attempts; null falls back to DEFAULT_DURATION_MINUTES */
    durationMinutes: int("durationMinutes"),
    /** null = unlimited */
    maxAttempts: int("maxAttempts"),
    isPublished: boolean("isPublished").default(false).notNull(),
    sortOrder: int("sortOrder").default(0).notNull(),
    /**
     * full = passages/audio/prompts stored on the site;
     * answer_sheet = students use their own book, the site only stores the answer key.
     */
    format: mysqlEnum("format", ["full", "answer_sheet"])
      .default("full")
      .notNull(),
    /** Book series, e.g. "cambridge" for Cambridge IELTS 1–21 */
    series: varchar("series", { length: 50 }),
    bookNumber: int("bookNumber"),
    testNumber: int("testNumber"),
    /** Unused: question types now come from each question (see practiceTypeOfQuestion). Kept so no migration is needed. */
    practiceType: varchar("practiceType", { length: 60 }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    index("mock_tests_series_idx").on(
      table.series,
      table.bookNumber,
      table.testNumber
    ),
    index("mock_tests_practice_type_idx").on(table.practiceType),
    index("mock_tests_set_idx").on(table.setId),
  ]
);

/** A reading passage, listening part, writing task or speaking part. */
export const mockSections = mysqlTable(
  "mock_sections",
  {
    id: int("id").autoincrement().primaryKey(),
    testId: int("testId").notNull(),
    title: varchar("title", { length: 255 }).notNull(),
    instructions: text("instructions"),
    /** Reading passage text or writing/speaking context */
    content: text("content"),
    /** Optional Listening layout using [[question number]] placeholders. */
    questionLayout: text("questionLayout"),
    imageUrl: text("imageUrl"),
    audioUrl: text("audioUrl"),
    sortOrder: int("sortOrder").default(0).notNull(),
  },
  table => [index("mock_sections_test_idx").on(table.testId)]
);

export const mockQuestions = mysqlTable(
  "mock_questions",
  {
    id: int("id").autoincrement().primaryKey(),
    testId: int("testId").notNull(),
    sectionId: int("sectionId").notNull(),
    type: mysqlEnum("type", MOCK_QUESTION_TYPES).notNull(),
    /** Instructions shown immediately before this question/group. */
    instruction: text("instruction"),
    prompt: text("prompt").notNull(),
    /** Choices for mcq */
    options: json("options").$type<string[]>(),
    /** Accepted answers for auto-marked types (any match is correct) */
    answers: json("answers").$type<string[]>(),
    explanation: text("explanation"),
    points: int("points").default(1).notNull(),
    /** Writing tasks */
    minWords: int("minWords"),
    /** Speaking prompts */
    prepSeconds: int("prepSeconds"),
    responseSeconds: int("responseSeconds"),
    /** Speaking: the examiner asking the question, played before the student answers. */
    audioUrl: text("audioUrl"),
    sortOrder: int("sortOrder").default(0).notNull(),
  },
  table => [index("mock_questions_test_idx").on(table.testId)]
);

/** Stored AI evaluation of a Writing/Speaking attempt. */
export type AiEvaluation = {
  status: "pending" | "done" | "failed";
  /** Criterion name → band (multiples of 0.5) */
  criteria?: Record<string, number>;
  /** Short reason per criterion */
  comments?: Record<string, string>;
  band?: number;
  feedback?: string;
  answerFeedback?: { questionId: number; feedback: string }[];
  /** True once the AI result was written into the attempt's grade (practice tests) */
  applied?: boolean;
  model?: string;
  error?: string;
  createdAt: string;
};

export const mockAttempts = mysqlTable(
  "mock_attempts",
  {
    id: int("id").autoincrement().primaryKey(),
    testId: int("testId").notNull(),
    /** app_users.id of the student */
    userId: int("userId").notNull(),
    status: mysqlEnum("status", ["in_progress", "submitted", "graded"])
      .default("in_progress")
      .notNull(),
    /** Chosen by the student when starting: "exam" is timed and mentor-marked, "practice" is untimed with answers and AI marking shown straight away */
    mode: mysqlEnum("mode", ["exam", "practice"]).default("exam").notNull(),
    /** PRACTICE_TYPES key when the student drills one question type: only those questions are shown and marked */
    practiceType: varchar("practiceType", { length: 60 }),
    startedAt: timestamp("startedAt").defaultNow().notNull(),
    /** Hard deadline for timed attempts */
    deadlineAt: timestamp("deadlineAt"),
    submittedAt: timestamp("submittedAt"),
    rawScore: int("rawScore"),
    maxScore: int("maxScore"),
    band: varchar("band", { length: 8 }),
    /** Writing/Speaking criterion bands, e.g. { "Task Response": 6.5, ... } */
    criteria: json("criteria").$type<Record<string, number>>(),
    feedback: text("feedback"),
    gradedAt: timestamp("gradedAt"),
    /** AI marking of Writing/Speaking (see server/aiGrading.ts); applied as the grade for practice, a suggestion for exams */
    aiEvaluation: json("aiEvaluation").$type<AiEvaluation>(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    index("mock_attempts_user_idx").on(table.userId),
    index("mock_attempts_test_idx").on(table.testId),
  ]
);

export const mockAnswers = mysqlTable(
  "mock_answers",
  {
    id: int("id").autoincrement().primaryKey(),
    attemptId: int("attemptId").notNull(),
    questionId: int("questionId").notNull(),
    response: text("response"),
    /** Recorded speaking answer */
    audioUrl: text("audioUrl"),
    isCorrect: boolean("isCorrect"),
    feedback: text("feedback"),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    uniqueIndex("mock_answers_attempt_question_uq").on(
      table.attemptId,
      table.questionId
    ),
  ]
);

export type MockTest = typeof mockTests.$inferSelect;
export type MockSection = typeof mockSections.$inferSelect;
export type MockQuestion = typeof mockQuestions.$inferSelect;
export type MockAttempt = typeof mockAttempts.$inferSelect;
export type MockAnswer = typeof mockAnswers.$inferSelect;

// ============================================
// SALES CRM
// Mirrors the Lead_Management_Sass tables so its database can be imported as is.
// Staff ids point at app_users.id. All times are stored as UTC.
// ============================================

/** Course catalogue used by sales (separate from the website course pages). */
export const crmCourses = mysqlTable("crm_courses", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 150 }).notNull().unique(),
  code: varchar("code", { length: 50 }),
  category: varchar("category", { length: 40 }).default("IELTS").notNull(),
  defaultFee: decimal("defaultFee", { precision: 12, scale: 2 }),
  duration: varchar("duration", { length: 100 }),
  totalClasses: varchar("totalClasses", { length: 100 }),
  classSchedule: varchar("classSchedule", { length: 255 }),
  modeAvailable: varchar("modeAvailable", { length: 40 })
    .default("Both")
    .notNull(),
  offerFee: decimal("offerFee", { precision: 12, scale: 2 }),
  batchInfo: varchar("batchInfo", { length: 255 }),
  description: text("description"),
  isActive: boolean("isActive").default(true).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const crmLeads = mysqlTable(
  "crm_leads",
  {
    id: int("id").autoincrement().primaryKey(),
    /** Human id such as FL-01643. */
    externalLeadId: varchar("externalLeadId", { length: 32 }).notNull(),
    createdById: int("createdById"),
    /** Who owns the lead now. */
    assignedToId: int("assignedToId"),
    name: varchar("name", { length: 191 }),
    rawPhone: varchar("rawPhone", { length: 64 }),
    /** Digits only (8801XXXXXXXXX). One lead per number. */
    normalizedPhone: varchar("normalizedPhone", { length: 32 }),
    whatsappUsername: varchar("whatsappUsername", { length: 100 }),
    whatsappOptIn: boolean("whatsappOptIn").default(true).notNull(),
    whatsappOptedOutAt: timestamp("whatsappOptedOutAt"),
    whatsappLastInboundAt: timestamp("whatsappLastInboundAt"),
    address: varchar("address", { length: 500 }),
    leadSource: varchar("leadSource", { length: 120 }),
    courseId: int("courseId"),
    courseName: varchar("courseName", { length: 191 }),
    leadType: varchar("leadType", { length: 40 }).default("IELTS").notNull(),
    mode: mysqlEnum("mode", CRM_MODES),
    status: varchar("status", { length: 80 }).default("New Lead").notNull(),
    priority: mysqlEnum("priority", CRM_PRIORITIES),
    nextFollowupAt: timestamp("nextFollowupAt"),
    callAttempts: int("callAttempts").default(0).notNull(),
    courseFee: decimal("courseFee", { precision: 12, scale: 2 }),
    discount: decimal("discount", { precision: 12, scale: 2 })
      .default("0.00")
      .notNull(),
    openingPaid: decimal("openingPaid", { precision: 12, scale: 2 })
      .default("0.00")
      .notNull(),
    paid: decimal("paid", { precision: 12, scale: 2 })
      .default("0.00")
      .notNull(),
    due: decimal("due", { precision: 12, scale: 2 }),
    batchName: varchar("batchName", { length: 150 }),
    needsReview: boolean("needsReview").default(false).notNull(),
    reviewReasonsJson: text("reviewReasonsJson"),
    isImported: boolean("isImported").default(false).notNull(),
    hasLegacyUntrackedHistory: boolean("hasLegacyUntrackedHistory")
      .default(false)
      .notNull(),
    legacyConversationNotes: text("legacyConversationNotes"),
    /** Old spreadsheet columns kept as received (raw dates, raw fees, source records). */
    legacyJson: text("legacyJson"),
    isArchived: boolean("isArchived").default(false).notNull(),
    archivedAt: timestamp("archivedAt"),
    archivedById: int("archivedById"),
    /** Bumped on every save so two people cannot overwrite each other. */
    version: int("version").default(1).notNull(),
    lastMeaningfulUpdatedAt: timestamp("lastMeaningfulUpdatedAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    uniqueIndex("crm_leads_external_uq").on(table.externalLeadId),
    uniqueIndex("crm_leads_phone_uq").on(table.normalizedPhone),
    uniqueIndex("crm_leads_wa_uq").on(table.whatsappUsername),
    index("crm_leads_owner_status_idx").on(table.assignedToId, table.status),
    index("crm_leads_followup_idx").on(
      table.assignedToId,
      table.nextFollowupAt
    ),
    index("crm_leads_source_idx").on(table.leadSource),
    index("crm_leads_archived_idx").on(table.isArchived, table.status),
    index("crm_leads_review_idx").on(table.needsReview),
  ]
);
export type CrmLead = typeof crmLeads.$inferSelect;

export const crmLeadNotes = mysqlTable(
  "crm_lead_notes",
  {
    id: int("id").autoincrement().primaryKey(),
    leadId: int("leadId").notNull(),
    authorId: int("authorId"),
    ownerIdAtTime: int("ownerIdAtTime"),
    body: text("body").notNull(),
    isLegacyImported: boolean("isLegacyImported").default(false).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [index("crm_notes_lead_idx").on(table.leadId, table.createdAt)]
);

export const crmFollowUps = mysqlTable(
  "crm_follow_ups",
  {
    id: int("id").autoincrement().primaryKey(),
    leadId: int("leadId").notNull(),
    scheduledById: int("scheduledById"),
    assignedToId: int("assignedToId"),
    dueAt: timestamp("dueAt").notNull(),
    type: mysqlEnum("type", CRM_FOLLOW_UP_TYPES).default("CALLBACK").notNull(),
    note: varchar("note", { length: 500 }),
    status: mysqlEnum("status", [
      "PENDING",
      "COMPLETED",
      "CANCELLED",
      "SUPERSEDED",
    ])
      .default("PENDING")
      .notNull(),
    completedAt: timestamp("completedAt"),
    completedById: int("completedById"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    index("crm_followups_lead_idx").on(table.leadId, table.status),
    index("crm_followups_owner_due_idx").on(
      table.assignedToId,
      table.status,
      table.dueAt
    ),
  ]
);

export const crmCalls = mysqlTable(
  "crm_calls",
  {
    id: int("id").autoincrement().primaryKey(),
    leadId: int("leadId").notNull(),
    actorId: int("actorId").notNull(),
    ownerIdAtTime: int("ownerIdAtTime"),
    outcome: mysqlEnum("outcome", CRM_CALL_OUTCOMES).notNull(),
    durationSeconds: int("durationSeconds"),
    note: varchar("note", { length: 500 }),
    attemptedAt: timestamp("attemptedAt").defaultNow().notNull(),
  },
  table => [
    index("crm_calls_lead_idx").on(table.leadId, table.attemptedAt),
    index("crm_calls_owner_idx").on(table.ownerIdAtTime, table.attemptedAt),
  ]
);

/** Every hand-over of a lead. The earlier owner keeps credit for the work they did. */
export const crmTransfers = mysqlTable(
  "crm_transfers",
  {
    id: int("id").autoincrement().primaryKey(),
    leadId: int("leadId").notNull(),
    fromId: int("fromId"),
    toId: int("toId").notNull(),
    actorId: int("actorId").notNull(),
    note: varchar("note", { length: 500 }),
    transferredAt: timestamp("transferredAt").defaultNow().notNull(),
    /** Null until the new owner has seen the "leads transferred to you" notice. */
    seenByRecipientAt: timestamp("seenByRecipientAt"),
  },
  table => [
    index("crm_transfers_lead_idx").on(table.leadId, table.transferredAt),
    index("crm_transfers_unseen_idx").on(table.toId, table.seenByRecipientAt),
  ]
);

export const crmEnrollments = mysqlTable(
  "crm_enrollments",
  {
    id: int("id").autoincrement().primaryKey(),
    leadId: int("leadId").notNull(),
    enrolledById: int("enrolledById"),
    /** Sales member credited with the enrollment. */
    creditedToId: int("creditedToId"),
    courseName: varchar("courseName", { length: 191 }),
    batchName: varchar("batchName", { length: 150 }),
    mode: mysqlEnum("mode", CRM_MODES),
    agreedFee: decimal("agreedFee", { precision: 12, scale: 2 }),
    discount: decimal("discount", { precision: 12, scale: 2 })
      .default("0.00")
      .notNull(),
    financialsPendingReview: boolean("financialsPendingReview")
      .default(false)
      .notNull(),
    status: mysqlEnum("status", ["ACTIVE", "REVERSED"])
      .default("ACTIVE")
      .notNull(),
    reversedAt: timestamp("reversedAt"),
    reversedById: int("reversedById"),
    reversalReason: varchar("reversalReason", { length: 500 }),
    isLegacyImported: boolean("isLegacyImported").default(false).notNull(),
    /** The verified website enrollment created for this student, when there is one. */
    websiteEnrollmentId: int("websiteEnrollmentId"),
    enrolledAt: timestamp("enrolledAt").defaultNow().notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    index("crm_enrollments_lead_idx").on(table.leadId, table.status),
    index("crm_enrollments_credit_idx").on(
      table.creditedToId,
      table.status,
      table.enrolledAt
    ),
  ]
);

/** Money received (or returned) for a lead. Rows are never edited. */
export const crmPayments = mysqlTable(
  "crm_payments",
  {
    id: int("id").autoincrement().primaryKey(),
    leadId: int("leadId").notNull(),
    enrollmentId: int("enrollmentId"),
    recordedById: int("recordedById"),
    creditedToId: int("creditedToId"),
    entryType: mysqlEnum("entryType", CRM_PAYMENT_ENTRY_TYPES)
      .default("PAYMENT")
      .notNull(),
    amount: decimal("amount", { precision: 12, scale: 2 }).notNull(),
    method: mysqlEnum("method", CRM_PAYMENT_METHODS).default("BKASH").notNull(),
    referenceNo: varchar("referenceNo", { length: 120 }),
    note: varchar("note", { length: 500 }),
    paidAt: timestamp("paidAt").defaultNow().notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    index("crm_payments_lead_idx").on(table.leadId, table.paidAt),
    index("crm_payments_paid_idx").on(table.paidAt),
  ]
);

/** The activity log: who did what to which lead, and who gets credit for it. */
export const crmActivity = mysqlTable(
  "crm_activity",
  {
    id: int("id").autoincrement().primaryKey(),
    externalEventId: varchar("externalEventId", { length: 100 }),
    leadId: int("leadId").notNull(),
    actorId: int("actorId"),
    creditedToId: int("creditedToId"),
    eventType: varchar("eventType", { length: 40 }).notNull(),
    isCreationOnly: boolean("isCreationOnly").default(false).notNull(),
    statusChanged: boolean("statusChanged").default(false).notNull(),
    previousStatus: varchar("previousStatus", { length: 80 }),
    newStatus: varchar("newStatus", { length: 80 }),
    fieldsChangedJson: text("fieldsChangedJson"),
    beforeJson: text("beforeJson"),
    afterJson: text("afterJson"),
    summary: varchar("summary", { length: 500 }),
    importProvenance: varchar("importProvenance", { length: 255 }),
    occurredAt: timestamp("occurredAt").defaultNow().notNull(),
  },
  table => [
    uniqueIndex("crm_activity_external_uq").on(table.externalEventId),
    index("crm_activity_time_idx").on(table.occurredAt, table.creditedToId),
    index("crm_activity_lead_idx").on(table.leadId, table.occurredAt),
    index("crm_activity_type_idx").on(table.eventType, table.occurredAt),
  ]
);

/** When each staff member was online, for the work-hours report. */
export const crmPresence = mysqlTable(
  "crm_presence",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("userId").notNull(),
    sessionId: varchar("sessionId", { length: 128 }),
    onlineAt: timestamp("onlineAt").notNull(),
    lastActiveAt: timestamp("lastActiveAt").notNull(),
    offlineAt: timestamp("offlineAt"),
  },
  table => [
    index("crm_presence_user_idx").on(table.userId, table.onlineAt),
    index("crm_presence_time_idx").on(table.onlineAt),
  ]
);

/** Messages from the Admin to the sales team (all or one person). */
export const crmMessages = mysqlTable(
  "crm_messages",
  {
    id: int("id").autoincrement().primaryKey(),
    senderId: int("senderId").notNull(),
    target: mysqlEnum("target", ["ALL", "SPECIFIC"]).default("ALL").notNull(),
    recipientId: int("recipientId"),
    title: varchar("title", { length: 200 }),
    body: text("body").notNull(),
    priority: mysqlEnum("priority", ["NORMAL", "IMPORTANT", "URGENT"])
      .default("NORMAL")
      .notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    index("crm_messages_idx").on(
      table.target,
      table.recipientId,
      table.createdAt
    ),
  ]
);

export const crmMessageReads = mysqlTable(
  "crm_message_reads",
  {
    messageId: int("messageId").notNull(),
    userId: int("userId").notNull(),
    readAt: timestamp("readAt").defaultNow().notNull(),
  },
  table => [
    uniqueIndex("crm_message_reads_uq").on(table.messageId, table.userId),
  ]
);

export const crmWaTemplates = mysqlTable(
  "crm_wa_templates",
  {
    id: int("id").autoincrement().primaryKey(),
    name: varchar("name", { length: 120 }).notNull(),
    displayName: varchar("displayName", { length: 160 }).notNull(),
    languageCode: varchar("languageCode", { length: 16 })
      .default("en")
      .notNull(),
    category: mysqlEnum("category", ["UTILITY", "MARKETING"])
      .default("UTILITY")
      .notNull(),
    bodyPreview: text("bodyPreview").notNull(),
    variableNamesJson: text("variableNamesJson").notNull(),
    approvalStatus: mysqlEnum("approvalStatus", [
      "APPROVED",
      "PENDING",
      "REJECTED",
    ])
      .default("APPROVED")
      .notNull(),
    isActive: boolean("isActive").default(true).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    uniqueIndex("crm_wa_templates_uq").on(table.name, table.languageCode),
  ]
);

export const crmWaBatches = mysqlTable(
  "crm_wa_batches",
  {
    id: int("id").autoincrement().primaryKey(),
    actorId: int("actorId").notNull(),
    idempotencyKey: varchar("idempotencyKey", { length: 128 }).notNull(),
    sendMode: mysqlEnum("sendMode", ["TEXT", "TEMPLATE"]).notNull(),
    messageBody: text("messageBody"),
    templateId: int("templateId"),
    templateName: varchar("templateName", { length: 120 }),
    fallbackTemplateId: int("fallbackTemplateId"),
    templateParamsJson: text("templateParamsJson"),
    requestedCount: int("requestedCount").default(0).notNull(),
    acceptedCount: int("acceptedCount").default(0).notNull(),
    skippedCount: int("skippedCount").default(0).notNull(),
    failedCount: int("failedCount").default(0).notNull(),
    status: mysqlEnum("status", ["PROCESSING", "COMPLETED"])
      .default("PROCESSING")
      .notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    completedAt: timestamp("completedAt"),
  },
  table => [
    uniqueIndex("crm_wa_batches_uq").on(table.actorId, table.idempotencyKey),
  ]
);

export const crmWaRecipients = mysqlTable(
  "crm_wa_recipients",
  {
    id: int("id").autoincrement().primaryKey(),
    batchId: int("batchId").notNull(),
    requestedLeadId: int("requestedLeadId").notNull(),
    leadId: int("leadId"),
    phoneE164: varchar("phoneE164", { length: 24 }),
    dedupPhoneKey: varchar("dedupPhoneKey", { length: 24 }),
    deliveryChannel: mysqlEnum("deliveryChannel", ["TEXT", "TEMPLATE"]),
    renderedMessage: text("renderedMessage"),
    status: mysqlEnum("status", [
      "PENDING",
      "SENDING",
      "ACCEPTED",
      "DELIVERED",
      "READ",
      "SKIPPED",
      "FAILED",
    ])
      .default("PENDING")
      .notNull(),
    skipReason: varchar("skipReason", { length: 64 }),
    errorCode: varchar("errorCode", { length: 80 }),
    errorMessage: varchar("errorMessage", { length: 300 }),
    providerMessageId: varchar("providerMessageId", { length: 160 }),
    acceptedAt: timestamp("acceptedAt"),
    deliveredAt: timestamp("deliveredAt"),
    readAt: timestamp("readAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    uniqueIndex("crm_wa_recipients_uq").on(table.batchId, table.dedupPhoneKey),
    index("crm_wa_recipients_msg_idx").on(table.providerMessageId),
  ]
);
