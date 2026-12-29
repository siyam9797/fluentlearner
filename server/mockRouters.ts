/**
 * tRPC routes for IELTS mock tests:
 *  - mockTests.*   admin: build tests, review attempts, grade Writing/Speaking
 *  - students.*    admin: manage student logins
 *  - student.*     signed-in students: take tests and see results
 */
import { z } from "zod";
import { nanoid } from "nanoid";
import { TRPCError } from "@trpc/server";
import {
  MOCK_MODULES,
  MOCK_QUESTION_TYPES,
  type AiEvaluation,
} from "./database/schema";
import {
  adminProcedure,
  enrollmentManagerProcedure,
  router,
  studentProcedure,
  superAdminProcedure,
} from "./_core/trpc";
import { hashPassword } from "./_core/password";
import {
  createAppUser,
  getAppUserByEmail,
  getAppUserById,
  updateAppUserAvatar,
} from "./db";
import { storagePut, storagePutNamed } from "./storage";
import * as mock from "./mockDb";
import { createImageLocalizer } from "./embeddedImages";
import {
  APP_ROLES,
  canChangeEmailOf,
  canCreateUserWithRole,
  canManageAccountOf,
  canSeeUpcoming,
} from "@shared/roles";
import {
  BOOK_SERIES_KEYS,
  RESOURCE_FILES_HIDDEN,
  SPEAKING_COMING_SOON,
  choiceSelectionCount,
  sectionLimit,
} from "@shared/mock";
import { parseDriveLink } from "@shared/googleDrive";
import { isAiGradingConfigured, runAiEvaluation } from "./aiGrading";

const questionInput = z
  .object({
    id: z.number().int().positive().optional(),
    type: z.enum(MOCK_QUESTION_TYPES),
    instruction: z.string().nullish(),
    prompt: z.string().trim(),
    options: z.array(z.string()).nullish(),
    answers: z.array(z.string()).nullish(),
    explanation: z.string().nullish(),
    points: z.number().int().min(0).max(10).default(1),
    minWords: z.number().int().min(0).nullish(),
    prepSeconds: z.number().int().min(0).nullish(),
    responseSeconds: z.number().int().min(0).nullish(),
    audioUrl: z.string().trim().max(2048).nullish(),
  })
  // A diagram part can be just its number, which is printed on the diagram;
  // a Writing task's text, or a Speaking cue card, lives in its section.
  .refine(
    question =>
      question.prompt.length > 0 ||
      question.type === "diagram_labeling" ||
      question.type === "map_labeling" ||
      question.type === "plan_labeling" ||
      question.type === "writing" ||
      question.type === "speaking",
    { message: "Every question needs a prompt", path: ["prompt"] }
  );

const sectionInput = z.object({
  id: z.number().int().positive().optional(),
  title: z.string().trim().min(1, "Every section needs a title"),
  instructions: z.string().nullish(),
  content: z.string().nullish(),
  questionLayout: z.string().nullish(),
  imageUrl: z.string().nullish(),
  audioUrl: z.string().nullish(),
  questions: z.array(questionInput),
});

const testInput = z.object({
  title: z.string().trim().min(1, "Title is required"),
  description: z.string().nullish(),
  module: z.enum(MOCK_MODULES),
  variant: z.enum(["academic", "general"]).default("academic"),
  durationMinutes: z.number().int().min(1).max(300).nullish(),
  maxAttempts: z.number().int().min(1).max(100).nullish(),
  isPublished: z.boolean().default(false),
  sortOrder: z.number().int().default(0),
  format: z.enum(["full", "answer_sheet"]).default("full"),
  series: z.string().trim().max(50).nullish(),
  bookNumber: z.number().int().min(1).max(99).nullish(),
  testNumber: z.number().int().min(1).max(20).nullish(),
});

const answerInput = z.object({
  questionId: z.number().int().positive(),
  response: z.string().max(20_000).nullish(),
  audioUrl: z.string().nullish(),
});

const bandValue = z.number().min(0).max(9).multipleOf(0.5);

const MB = 1024 * 1024;

function decodeUpload(base64: string, maxBytes: number) {
  const buffer = Buffer.from(base64, "base64");
  if (buffer.length > maxBytes) {
    throw new TRPCError({
      code: "PAYLOAD_TOO_LARGE",
      message: `File must be under ${Math.round(maxBytes / MB)}MB`,
    });
  }
  return buffer;
}

function extension(filename: string, fallback: string) {
  const ext = filename
    .split(".")
    .pop()
    ?.toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  return ext && ext.length <= 5 ? ext : fallback;
}

export const mockTestsRouter = router({
  list: adminProcedure.query(() => mock.listTestsWithStats()),

  get: adminProcedure
    .input(z.object({ id: z.number().int() }))
    .query(async ({ input }) => {
      const test = await mock.getTestTree(input.id);
      if (!test)
        throw new TRPCError({ code: "NOT_FOUND", message: "Test not found" });
      return test;
    }),

  /** Replaces a module's questions with a copy of another test's same module. */
  copyFrom: adminProcedure
    .input(
      z.object({
        sourceId: z.number().int().positive(),
        targetId: z.number().int().positive(),
      })
    )
    .mutation(({ input }) =>
      mock.copyModuleContent(input.sourceId, input.targetId)
    ),

  /** The exam screen exactly as students see it, without starting an attempt. */
  preview: adminProcedure
    .input(z.object({ id: z.number().int() }))
    .query(async ({ input }) => {
      const view = await mock.getPreviewView(input.id);
      return {
        ...view,
        attempt: { ...view.attempt, aiEvaluation: studentAiView(null) },
      };
    }),

  save: adminProcedure
    .input(
      z
        .object({
          id: z.number().int().positive().nullable(),
          test: testInput,
          sections: z.array(sectionInput),
        })
        .superRefine(({ test, sections }, ctx) => {
          if (test.module !== "listening") return;
          const counts = sections.map(section =>
            section.questions.reduce(
              (total, question) =>
                total + Math.max(1, choiceSelectionCount(question.type)),
              0
            )
          );
          sections.forEach((section, index) => {
            const limit = sectionLimit(counts, index);
            if (counts[index] > limit)
              ctx.addIssue({
                code: "custom",
                path: ["sections", index, "questions"],
                message: `${section.title} cannot contain more than ${limit} questions`,
              });
          });
        })
    )
    .mutation(async ({ input }) => {
      // Pasted images are copied to our uploads before the HTML is stored.
      const images = createImageLocalizer();
      const sections = [];
      for (const section of input.sections) {
        const questions = [];
        for (const question of section.questions)
          questions.push({
            ...question,
            instruction: await images.localize(question.instruction),
          });
        sections.push({
          ...section,
          questions,
          content: await images.localize(section.content),
          questionLayout: await images.localize(section.questionLayout),
          instructions: await images.localize(section.instructions),
        });
      }
      const id = await mock.saveTestTree(input.id, input.test, sections);
      return { id, failedImages: images.failedCount() };
    }),

  setPublished: adminProcedure
    .input(z.object({ id: z.number().int(), isPublished: z.boolean() }))
    .mutation(({ input }) =>
      mock.setTestPublished(input.id, input.isPublished)
    ),

  delete: adminProcedure
    .input(z.object({ id: z.number().int() }))
    .mutation(({ input }) => mock.deleteTest(input.id)),

  attempts: adminProcedure
    .input(
      z
        .object({
          testId: z.number().int().optional(),
          userId: z.number().int().optional(),
          status: z.enum(["in_progress", "submitted", "graded"]).optional(),
        })
        .default({})
    )
    .query(({ input }) => mock.listAttempts(input)),

  attempt: adminProcedure
    .input(z.object({ id: z.number().int() }))
    .query(({ input }) => mock.getAttemptForAdmin(input.id)),

  /** Super Admin only: permanently removes an attempt and its answers. */
  deleteAttempt: superAdminProcedure
    .input(z.object({ id: z.number().int() }))
    .mutation(async ({ input }) => {
      await mock.deleteAttempt(input.id);
      return { ok: true };
    }),

  grade: adminProcedure
    .input(
      z.object({
        attemptId: z.number().int(),
        criteria: z.record(z.string(), bandValue).nullish(),
        band: bandValue.nullish(),
        feedback: z.string().max(20_000).nullish(),
        answerFeedback: z
          .array(
            z.object({
              questionId: z.number().int(),
              feedback: z.string().max(20_000).nullable(),
            })
          )
          .optional(),
      })
    )
    .mutation(({ input }) => mock.gradeAttempt(input)),

  /** Whether AI marking of Writing/Speaking is switched on (an API key is set). */
  aiAvailable: adminProcedure.query(async () => ({
    available: await isAiGradingConfigured(),
  })),

  /** Admin: (re-)run AI marking for a submitted Writing/Speaking attempt; returns the suggestion. */
  aiEvaluate: adminProcedure
    .input(z.object({ attemptId: z.number().int() }))
    .mutation(async ({ input }) => {
      if (!(await isAiGradingConfigured()))
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message:
            "AI marking isn't set up. The Super Admin can add an API key in Settings → AI marking.",
        });
      const evaluation = await runAiEvaluation(input.attemptId);
      if (!evaluation)
        throw new TRPCError({
          code: "BAD_REQUEST",
          message:
            "AI marking failed or this attempt can't be marked by AI. Check the attempt's AI status.",
        });
      return evaluation;
    }),

  /** Admin: upload listening audio or a writing task image. */
  uploadMedia: adminProcedure
    .input(
      z.object({
        base64: z.string(),
        filename: z.string(),
        contentType: z.string(),
      })
    )
    .mutation(async ({ input }) => {
      const isAudio = input.contentType.startsWith("audio/");
      if (!isAudio && !input.contentType.startsWith("image/")) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Upload an audio or image file",
        });
      }
      const buffer = decodeUpload(input.base64, isAudio ? 60 * MB : 10 * MB);
      const folder = isAudio ? "mock-audio" : "images";
      return storagePutNamed(
        folder,
        input.filename,
        buffer,
        isAudio ? "mp3" : "jpg"
      );
    }),
});

const testSetInput = z.object({
  title: z.string().trim().min(1, "Title is required").max(200),
  description: z.string().nullish(),
  variant: z.enum(["academic", "general"]).default("academic"),
  series: z.string().trim().max(50).nullish(),
  bookNumber: z.number().int().min(1).max(99).nullish(),
  testNumber: z.number().int().min(1).max(20).nullish(),
});

/** Full IELTS tests: created first, then each module's questions are added in the test editor. */
export const mockTestSetsRouter = router({
  list: adminProcedure.query(() => mock.listTestSets()),

  create: adminProcedure
    .input(testSetInput)
    .mutation(async ({ input }) => ({ id: await mock.createTestSet(input) })),

  /** Adds every test of a book (Cambridge, Practice Tests Plus) at once; tests already added are skipped. */
  createBook: adminProcedure
    .input(
      z.object({
        series: z.enum(BOOK_SERIES_KEYS),
        bookNumber: z.number().int().min(1).max(99),
        variant: z.enum(["academic", "general"]).default("academic"),
        testCount: z.number().int().min(1).max(20),
      })
    )
    .mutation(({ input }) => mock.createBook(input)),

  update: adminProcedure
    .input(z.object({ id: z.number().int().positive(), data: testSetInput }))
    .mutation(({ input }) => mock.updateTestSet(input.id, input.data)),

  delete: adminProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(({ input }) => mock.deleteTestSet(input.id)),
});

export const studentsRouter = router({
  list: adminProcedure.query(() => mock.listStudents()),

  create: enrollmentManagerProcedure
    .input(
      z.object({
        name: z.string().trim().min(1),
        email: z.string().trim().email(),
        password: z.string().min(8, "Password must be at least 8 characters"),
      })
    )
    .mutation(async ({ input }) => {
      if (await getAppUserByEmail(input.email)) {
        throw new TRPCError({
          code: "CONFLICT",
          message: "An account with this email already exists",
        });
      }
      return createAppUser({
        name: input.name,
        email: input.email,
        passwordHash: await hashPassword(input.password),
        role: "student",
      });
    }),

  update: enrollmentManagerProcedure
    .input(
      z.object({
        id: z.number().int(),
        name: z.string().trim().min(1).optional(),
        isActive: z.boolean().optional(),
      })
    )
    .mutation(({ input }) =>
      mock.updateStudent(input.id, {
        name: input.name,
        isActive: input.isActive,
      })
    ),

  resetPassword: enrollmentManagerProcedure
    .input(
      z.object({
        id: z.number().int(),
        password: z.string().min(8, "Password must be at least 8 characters"),
      })
    )
    .mutation(async ({ input }) =>
      mock.updateStudent(input.id, {
        passwordHash: await hashPassword(input.password),
      })
    ),
});

/** Admins manage every account; Staff only student accounts, which stay students. */
function requireAccountManager(
  actorRole: string,
  targetRole: string,
  newRole?: string
) {
  if (
    !canManageAccountOf(actorRole, targetRole) ||
    !canManageAccountOf(actorRole, newRole ?? targetRole)
  ) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "You cannot manage this account",
    });
  }
}

export const usersRouter = router({
  /** Staff see student accounts only. */
  list: enrollmentManagerProcedure.query(async ({ ctx }) => {
    const accounts = await mock.listUsers();
    return accounts.filter(account =>
      canManageAccountOf(ctx.user.role, account.role)
    );
  }),

  create: adminProcedure
    .input(
      z.object({
        name: z.string().trim().min(1),
        email: z.string().trim().email(),
        password: z.string().min(8, "Password must be at least 8 characters"),
        role: z.enum(APP_ROLES),
      })
    )
    .mutation(async ({ input, ctx }) => {
      if (!canCreateUserWithRole(ctx.user.role, input.role)) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "You cannot create an account with this role",
        });
      }
      if (await getAppUserByEmail(input.email)) {
        throw new TRPCError({
          code: "CONFLICT",
          message: "An account with this email already exists",
        });
      }
      return createAppUser({
        name: input.name,
        email: input.email,
        passwordHash: await hashPassword(input.password),
        role: input.role,
      });
    }),

  update: enrollmentManagerProcedure
    .input(
      z.object({
        id: z.number().int(),
        name: z.string().trim().min(1).optional(),
        email: z
          .string()
          .trim()
          .toLowerCase()
          .email("Enter a valid email address")
          .max(320)
          .optional(),
        role: z.enum(APP_ROLES).optional(),
        isActive: z.boolean().optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const target = await getAppUserById(input.id);
      if (!target) {
        throw new TRPCError({ code: "NOT_FOUND", message: "User not found" });
      }
      requireAccountManager(ctx.user.role, target.role, input.role);
      // The local developer login (id 0) is linked to the account with its email.
      const isSelf =
        target.id === ctx.user.id ||
        target.email.toLowerCase() === ctx.user.email?.toLowerCase();
      if (isSelf && (input.isActive === false || input.role)) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "You cannot disable or change your own role",
        });
      }
      if (
        ctx.user.role !== "super_admin" &&
        (target.role === "super_admin" ||
          target.role === "admin" ||
          input.role === "super_admin" ||
          input.role === "admin")
      ) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Only Super Admin can manage administrator roles",
        });
      }
      const emailChanged =
        input.email !== undefined && input.email !== target.email.toLowerCase();
      if (emailChanged) {
        if (!canChangeEmailOf(ctx.user.role, target.role))
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "You cannot change this account's email",
          });
        await mock.changeUserEmail(input.id, input.email!);
      }
      return mock.updateUser(input.id, {
        name: input.name,
        role: input.role,
        isActive: input.isActive,
      });
    }),

  /** Super Admin only: permanently deletes an account and its test attempts. */
  delete: superAdminProcedure
    .input(z.object({ id: z.number().int() }))
    .mutation(async ({ input, ctx }) => {
      const target = await getAppUserById(input.id);
      if (!target) {
        throw new TRPCError({ code: "NOT_FOUND", message: "User not found" });
      }
      // The local developer login (id 0) is linked to the account with its email.
      if (
        target.id === ctx.user.id ||
        target.email.toLowerCase() === ctx.user.email?.toLowerCase()
      ) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "You cannot delete your own account",
        });
      }
      await mock.deleteUser(input.id);
      return { ok: true };
    }),

  resetPassword: enrollmentManagerProcedure
    .input(
      z.object({
        id: z.number().int(),
        password: z.string().min(8, "Password must be at least 8 characters"),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const target = await getAppUserById(input.id);
      if (!target) {
        throw new TRPCError({ code: "NOT_FOUND", message: "User not found" });
      }
      requireAccountManager(ctx.user.role, target.role);
      if (
        ctx.user.role !== "super_admin" &&
        (target.role === "super_admin" || target.role === "admin")
      ) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Only Super Admin can reset an administrator password",
        });
      }
      return mock.updateUser(input.id, {
        passwordHash: await hashPassword(input.password),
      });
    }),
});

const resourceInput = z.object({
  title: z.string().trim().min(1),
  description: z.string().trim().max(2_000).nullish(),
  batchId: z.number().int().positive().nullish(),
  fileUrl: z.string().trim().min(1),
  fileName: z.string().trim().max(255).nullish(),
  mimeType: z.string().trim().max(120).nullish(),
  fileSize: z.number().int().nonnegative().nullish(),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().default(0),
});

/**
 * Resource files come from Google Drive: the link must be a Drive or Google Docs share link.
 * Stores its tidy form and Google's type, and clears the size an upload used to have.
 */
function driveFile(fileUrl: string) {
  const link = parseDriveLink(fileUrl);
  if (!link)
    throw new TRPCError({
      code: "BAD_REQUEST",
      message:
        "Paste a Google Drive share link (drive.google.com or docs.google.com)",
    });
  // Students get files through the portal, which can pass on a file but not a folder or a form.
  if (link.kind === "folder" || link.kind === "forms")
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `A ${link.label} can't be shared through the portal. Link the file itself.`,
    });
  return {
    fileUrl: link.url,
    mimeType: link.mimeType,
    fileName: null,
    fileSize: null,
  };
}

const vocabularyInput = z.object({
  word: z.string().trim().min(1).max(120),
  partOfSpeech: z.string().trim().min(1).max(50),
  meaning: z.string().trim().min(1).max(2_000),
  example: z.string().trim().min(1).max(2_000),
  topic: z.string().trim().min(1).max(100),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().default(0),
});

export const learningResourcesRouter = router({
  list: adminProcedure.query(() => mock.listLearningResources()),
  create: adminProcedure
    .input(resourceInput)
    .mutation(({ input }) =>
      mock.createLearningResource({ ...input, ...driveFile(input.fileUrl) })
    ),
  update: adminProcedure
    .input(
      z.object({
        id: z.number().int().positive(),
        data: resourceInput.partial(),
      })
    )
    .mutation(async ({ input }) => {
      const { fileUrl, ...data } = input.data;
      const current = await mock.getLearningResource(input.id);
      if (!current)
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Resource not found",
        });
      // Resources from before Google Drive keep their uploaded file until it is replaced.
      const file =
        fileUrl === undefined || fileUrl === current.fileUrl
          ? {}
          : driveFile(fileUrl);
      return mock.updateLearningResource(input.id, { ...data, ...file });
    }),
  delete: adminProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(({ input }) => mock.deleteLearningResource(input.id)),
  vocabularyList: adminProcedure.query(() => mock.listVocabulary()),
  vocabularyCreate: adminProcedure
    .input(vocabularyInput)
    .mutation(({ input }) => mock.createVocabularyWord(input)),
  vocabularyUpdate: adminProcedure
    .input(
      z.object({
        id: z.number().int().positive(),
        data: vocabularyInput.partial(),
      })
    )
    .mutation(({ input }) => mock.updateVocabularyWord(input.id, input.data)),
  vocabularyDelete: adminProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(({ input }) => mock.deleteVocabularyWord(input.id)),
});

/**
 * What students may see of an AI evaluation: the full result only once it has become their grade
 * (practice); for exams, just whether AI marking is running — the suggestion is for the mentor.
 */
function studentAiView(evaluation: AiEvaluation | null | undefined) {
  if (!evaluation) return null;
  if (evaluation.applied) return evaluation;
  return {
    status: evaluation.status,
    createdAt: evaluation.createdAt,
  } satisfies AiEvaluation;
}

export const studentRouter = router({
  profile: studentProcedure.query(async ({ ctx }) => {
    const user = await getAppUserById(ctx.user.id);
    if (!user)
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "Student account not found",
      });
    const [latest] = await mock.getStudentEnrollments(user.email);
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      avatarUrl: user.avatarUrl,
      targetBand: user.targetBand,
      createdAt: user.createdAt,
      lastSignedIn: user.lastSignedIn,
      /** From the student's latest enrollment; null until they enroll. */
      mobile: latest?.studentMobile ?? null,
    };
  }),

  enrollments: studentProcedure.query(async ({ ctx }) => {
    const user = await getAppUserById(ctx.user.id);
    return user ? mock.getStudentEnrollments(user.email) : [];
  }),

  updateProfile: studentProcedure
    .input(
      z.object({
        name: z.string().trim().min(2).max(255).optional(),
        targetBand: z
          .enum(["5.0", "5.5", "6.0", "6.5", "7.0", "7.5", "8.0", "8.5", "9.0"])
          .nullable()
          .optional(),
        mobile: z
          .string()
          .transform(value => value.replace(/[\s-]/g, ""))
          .pipe(
            z
              .string()
              .regex(/^01[3-9]\d{8}$/, "Enter a valid 11-digit mobile number")
          )
          .optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const { mobile, ...details } = input;
      // updateUser, not updateStudent: the Super Admin also uses the student portal.
      if (Object.keys(details).length)
        await mock.updateUser(ctx.user.id, details);
      if (mobile) {
        const user = await getAppUserById(ctx.user.id);
        if (!user || (await mock.updateStudentMobile(user.email, mobile)) === 0)
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Your mobile number is saved once you enroll in a course.",
          });
      }
      return { success: true } as const;
    }),

  uploadAvatar: studentProcedure
    .input(
      z.object({
        base64: z.string(),
        filename: z.string().min(1),
        contentType: z.string(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (!input.contentType.startsWith("image/"))
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Choose an image file",
        });
      const buffer = decodeUpload(input.base64, 5 * MB);
      const result = await storagePut(
        `uploads/student-avatars/${ctx.user.id}-${nanoid(8)}.${extension(input.filename, "jpg")}`,
        buffer,
        input.contentType
      );
      // Not updateStudent: that only matches student-role rows, and the Super Admin can use this too.
      await updateAppUserAvatar(ctx.user.id, result.url);
      return result;
    }),

  // Password changes for every account, students included, use auth.changePassword.

  tests: studentProcedure.query(async ({ ctx }) => {
    const tests = await mock.listStudentTests(ctx.user.id);
    return SPEAKING_COMING_SOON && !canSeeUpcoming(ctx.user.role)
      ? tests.filter(test => test.module !== "speaking")
      : tests;
  }),

  batch: studentProcedure.query(({ ctx }) => mock.getStudentBatch(ctx.user.id)),

  /**
   * Drive resources never show their Drive link to students: they get our portal link
   * (/api/resources/:id/file), which checks access and streams the file from Drive. That check
   * uses this list, so hiding resources here closes their files too.
   */
  resources: studentProcedure.query(async ({ ctx }) => {
    if (RESOURCE_FILES_HIDDEN && !canSeeUpcoming(ctx.user.role)) return [];
    return (await mock.listStudentResources(ctx.user.id)).map(row => {
      const drive = parseDriveLink(row.resource.fileUrl);
      return drive
        ? {
            ...row,
            resource: {
              ...row.resource,
              fileUrl: `/api/resources/${row.resource.id}/file`,
              driveKind: drive.kind,
            },
          }
        : { ...row, resource: { ...row.resource, driveKind: null } };
    });
  }),

  vocabulary: studentProcedure.query(() => mock.listVocabulary(true)),

  attempts: studentProcedure.query(async ({ ctx }) =>
    (await mock.listAttempts({ userId: ctx.user.id })).map(row => ({
      ...row,
      attempt: {
        ...row.attempt,
        aiEvaluation: studentAiView(row.attempt.aiEvaluation),
      },
    }))
  ),

  start: studentProcedure
    .input(
      z.object({
        testId: z.number().int(),
        mode: z.enum(["exam", "practice"]).default("exam"),
        /** PRACTICE_TYPES key: practise only this test's questions of that type */
        practiceType: z.string().max(60).nullish(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const attempt = await mock.startAttempt(
        input.testId,
        ctx.user.id,
        input.mode,
        input.practiceType ?? null
      );
      return { attemptId: attempt.id };
    }),

  attempt: studentProcedure
    .input(z.object({ id: z.number().int() }))
    .query(async ({ ctx, input }) => {
      const attempt = await mock.getOwnedAttempt(input.id, ctx.user.id);
      const view = await mock.getAttemptView(attempt, { revealAnswers: false });
      // Practice attempts reveal model answers and explanations once submitted.
      const result =
        attempt.mode === "practice"
          ? await mock.getAttemptView(attempt, { revealAnswers: true })
          : view;
      return {
        ...result,
        attempt: {
          ...result.attempt,
          aiEvaluation: studentAiView(result.attempt.aiEvaluation),
        },
      };
    }),

  save: studentProcedure
    .input(
      z.object({
        attemptId: z.number().int(),
        answers: z.array(answerInput).max(200),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const attempt = await mock.getOwnedAttempt(input.attemptId, ctx.user.id);
      await mock.saveAnswers(attempt, input.answers);
      return { savedAt: new Date() };
    }),

  submit: studentProcedure
    .input(
      z.object({
        attemptId: z.number().int(),
        answers: z.array(answerInput).max(200),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const attempt = await mock.getOwnedAttempt(input.attemptId, ctx.user.id);
      if (attempt.status === "in_progress") {
        try {
          await mock.saveAnswers(attempt, input.answers);
        } catch {
          // Time ran out: keep whatever was autosaved and close the attempt anyway.
        }
        await mock.finalizeAttempt(attempt.id);
      }
      return { attemptId: attempt.id };
    }),

  /** Upload one recorded speaking answer for an in-progress attempt. */
  uploadRecording: studentProcedure
    .input(
      z.object({
        attemptId: z.number().int(),
        questionId: z.number().int(),
        base64: z.string(),
        contentType: z.string(),
        /** Browser speech-to-text of the recording, used for AI marking */
        transcript: z.string().max(20_000).nullish(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (!input.contentType.startsWith("audio/"))
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Recording must be audio",
        });
      const attempt = await mock.getOwnedAttempt(input.attemptId, ctx.user.id);
      const buffer = decodeUpload(input.base64, 15 * MB);
      const ext = input.contentType.includes("mp4")
        ? "m4a"
        : input.contentType.includes("ogg")
          ? "ogg"
          : "webm";
      const { url } = await storagePut(
        `uploads/speaking/${attempt.id}-${input.questionId}-${nanoid(8)}.${ext}`,
        buffer,
        input.contentType
      );
      await mock.saveAnswers(attempt, [
        {
          questionId: input.questionId,
          audioUrl: url,
          ...(input.transcript !== undefined
            ? { response: input.transcript || null }
            : {}),
        },
      ]);
      return { url };
    }),
});
