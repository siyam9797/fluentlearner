/**
 * Data access and marking for IELTS mock tests.
 */
import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNull,
  like,
  not,
  or,
  sql,
} from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import type { AppRole } from "@shared/roles";
import {
  appUsers,
  batches,
  courses,
  enrollments,
  learningResources,
  mockAnswers,
  mockAttempts,
  mockQuestions,
  mockSections,
  mockTestSets,
  mockTests,
  vocabularyWords,
  type InsertLearningResource,
  type InsertVocabularyWord,
  type MockAttempt,
  type MockQuestion,
  type MockTest,
} from "./database/schema";
import { batchEnrolledCount, getDb } from "./db";
import { isAiGradingConfigured, queueAiEvaluation } from "./aiGrading";
import {
  AUTO_MARKED_TYPES,
  answerScore,
  bookSeries,
  bookTestTitle,
  bandFromRawScore,
  DEFAULT_DURATION_MINUTES,
  isAutoMarkedModule,
  MODULE_LABELS,
  overallFromCriteria,
  practiceQuestionIds,
  questionNumberCount,
  contentStatus,
  hasRichText,
  practiceTypeInfo,
  practiceTypesInTest,
  questionNumbers,
  SPEAKING_COMING_SOON,
  MOCK_TESTS_COMING_SOON,
  type MockModule,
  type MockQuestionType,
} from "@shared/mock";

/** Seconds of network slack allowed after a timed attempt's deadline. */
const DEADLINE_GRACE_MS = 30_000;

async function db() {
  const database = await getDb();
  if (!database)
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Database not available",
    });
  return database;
}

// ============================================
// Test structure
// ============================================

export type QuestionInput = {
  id?: number;
  type: MockQuestionType;
  instruction?: string | null;
  prompt: string;
  options?: string[] | null;
  answers?: string[] | null;
  explanation?: string | null;
  points?: number;
  minWords?: number | null;
  prepSeconds?: number | null;
  responseSeconds?: number | null;
  audioUrl?: string | null;
};

export type SectionInput = {
  id?: number;
  title: string;
  instructions?: string | null;
  content?: string | null;
  questionLayout?: string | null;
  imageUrl?: string | null;
  audioUrl?: string | null;
  questions: QuestionInput[];
};

export type TestInput = {
  title: string;
  description?: string | null;
  module: MockModule;
  variant: "academic" | "general";
  durationMinutes?: number | null;
  maxAttempts?: number | null;
  isPublished: boolean;
  sortOrder?: number;
  format?: "full" | "answer_sheet";
  series?: string | null;
  bookNumber?: number | null;
  testNumber?: number | null;
};

export async function listTestsWithStats() {
  const database = await db();
  const tests = await database
    .select()
    .from(mockTests)
    .orderBy(asc(mockTests.sortOrder), desc(mockTests.createdAt));
  const questions = await database
    .select({
      testId: mockQuestions.testId,
      sectionId: mockQuestions.sectionId,
      type: mockQuestions.type,
      prompt: mockQuestions.prompt,
      audioUrl: mockQuestions.audioUrl,
    })
    .from(mockQuestions);
  const sections = await database
    .select({
      id: mockSections.id,
      testId: mockSections.testId,
      content: mockSections.content,
      imageUrl: mockSections.imageUrl,
      audioUrl: mockSections.audioUrl,
    })
    .from(mockSections)
    .orderBy(asc(mockSections.sortOrder), asc(mockSections.id));
  const attemptCounts = await database
    .select({
      testId: mockAttempts.testId,
      total: sql<number>`count(*)`,
      awaiting: sql<number>`sum(case when ${mockAttempts.status} = 'submitted' then 1 else 0 end)`,
    })
    .from(mockAttempts)
    .groupBy(mockAttempts.testId);
  return tests.map(test => ({
    ...test,
    questionCount: questionNumberCount(
      questions.filter(q => q.testId === test.id)
    ),
    content: contentStatus(
      test,
      sections
        .filter(section => section.testId === test.id)
        .map(section => ({
          ...section,
          questions: questions.filter(q => q.sectionId === section.id),
        }))
    ),
    attemptCount: Number(
      attemptCounts.find(a => a.testId === test.id)?.total ?? 0
    ),
    awaitingGrading: Number(
      attemptCounts.find(a => a.testId === test.id)?.awaiting ?? 0
    ),
  }));
}

export async function getTestTree(testId: number) {
  const database = await db();
  const [test] = await database
    .select()
    .from(mockTests)
    .where(eq(mockTests.id, testId))
    .limit(1);
  if (!test) return null;
  const sections = await database
    .select()
    .from(mockSections)
    .where(eq(mockSections.testId, testId))
    .orderBy(asc(mockSections.sortOrder), asc(mockSections.id));
  const questions = await database
    .select()
    .from(mockQuestions)
    .where(eq(mockQuestions.testId, testId))
    .orderBy(asc(mockQuestions.sortOrder), asc(mockQuestions.id));
  return {
    ...test,
    sections: sections.map(section => ({
      ...section,
      questions: questions.filter(q => q.sectionId === section.id),
    })),
  };
}

/**
 * Create or update a test with all its sections and questions.
 * Existing rows keep their IDs so earlier student answers stay linked.
 */
export async function saveTestTree(
  testId: number | null,
  test: TestInput,
  sections: SectionInput[]
) {
  const database = await db();
  return database.transaction(async tx => {
    let id = testId;
    const testValues = {
      title: test.title,
      description: test.description ?? null,
      module: test.module,
      variant: test.variant,
      durationMinutes: test.durationMinutes ?? null,
      maxAttempts: test.maxAttempts ?? null,
      isPublished: test.isPublished,
      sortOrder: test.sortOrder ?? 0,
      format: test.format ?? "full",
      series: test.series || null,
      bookNumber: test.series ? (test.bookNumber ?? null) : null,
      testNumber: test.series ? (test.testNumber ?? null) : null,
    };
    if (id) {
      await tx.update(mockTests).set(testValues).where(eq(mockTests.id, id));
    } else {
      const [result] = await tx.insert(mockTests).values(testValues);
      id = result.insertId;
    }

    const existingSections = await tx
      .select({ id: mockSections.id })
      .from(mockSections)
      .where(eq(mockSections.testId, id));
    const existingQuestions = await tx
      .select({ id: mockQuestions.id })
      .from(mockQuestions)
      .where(eq(mockQuestions.testId, id));
    const keptSectionIds = new Set<number>();
    const keptQuestionIds = new Set<number>();

    for (const [sectionIndex, section] of sections.entries()) {
      const sectionValues = {
        testId: id,
        title: section.title,
        instructions: section.instructions ?? null,
        content: section.content ?? null,
        questionLayout: section.questionLayout ?? null,
        imageUrl: section.imageUrl ?? null,
        audioUrl: section.audioUrl ?? null,
        sortOrder: sectionIndex,
      };
      let sectionId =
        section.id && existingSections.some(s => s.id === section.id)
          ? section.id
          : null;
      if (sectionId) {
        await tx
          .update(mockSections)
          .set(sectionValues)
          .where(eq(mockSections.id, sectionId));
      } else {
        const [result] = await tx.insert(mockSections).values(sectionValues);
        sectionId = result.insertId;
      }
      keptSectionIds.add(sectionId);

      for (const [questionIndex, question] of section.questions.entries()) {
        const questionValues = {
          testId: id,
          sectionId,
          type: question.type,
          instruction: question.instruction ?? null,
          prompt: question.prompt,
          options: question.options ?? null,
          answers: question.answers ?? null,
          explanation: question.explanation ?? null,
          points: question.points ?? 1,
          minWords: question.minWords ?? null,
          prepSeconds: question.prepSeconds ?? null,
          responseSeconds: question.responseSeconds ?? null,
          audioUrl: question.audioUrl || null,
          sortOrder: questionIndex,
        };
        let questionId =
          question.id && existingQuestions.some(q => q.id === question.id)
            ? question.id
            : null;
        if (questionId) {
          await tx
            .update(mockQuestions)
            .set(questionValues)
            .where(eq(mockQuestions.id, questionId));
        } else {
          const [result] = await tx
            .insert(mockQuestions)
            .values(questionValues);
          questionId = result.insertId;
        }
        keptQuestionIds.add(questionId);
      }
    }

    const removedQuestions = existingQuestions
      .map(q => q.id)
      .filter(qid => !keptQuestionIds.has(qid));
    if (removedQuestions.length) {
      await tx
        .delete(mockAnswers)
        .where(inArray(mockAnswers.questionId, removedQuestions));
      await tx
        .delete(mockQuestions)
        .where(inArray(mockQuestions.id, removedQuestions));
    }
    const removedSections = existingSections
      .map(s => s.id)
      .filter(sid => !keptSectionIds.has(sid));
    if (removedSections.length)
      await tx
        .delete(mockSections)
        .where(inArray(mockSections.id, removedSections));

    return id;
  });
}

export async function deleteTest(testId: number) {
  const database = await db();
  await database.transaction(async tx => {
    const attempts = await tx
      .select({ id: mockAttempts.id })
      .from(mockAttempts)
      .where(eq(mockAttempts.testId, testId));
    if (attempts.length)
      await tx.delete(mockAnswers).where(
        inArray(
          mockAnswers.attemptId,
          attempts.map(a => a.id)
        )
      );
    await tx.delete(mockAttempts).where(eq(mockAttempts.testId, testId));
    await tx.delete(mockQuestions).where(eq(mockQuestions.testId, testId));
    await tx.delete(mockSections).where(eq(mockSections.testId, testId));
    await tx.delete(mockTests).where(eq(mockTests.id, testId));
  });
}

/**
 * Replaces one module's questions with a copy of another test's: sections (passages, audio,
 * images, prompts) and questions with their answers. The target keeps its own title, full test,
 * type and published state. Uploaded files are shared, not duplicated.
 */
export async function copyModuleContent(sourceId: number, targetId: number) {
  if (sourceId === targetId)
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Choose a different test to copy from",
    });
  const database = await db();
  return database.transaction(async tx => {
    const tests = await tx
      .select()
      .from(mockTests)
      .where(inArray(mockTests.id, [sourceId, targetId]));
    const source = tests.find(t => t.id === sourceId);
    const target = tests.find(t => t.id === targetId);
    if (!source || !target)
      throw new TRPCError({ code: "NOT_FOUND", message: "Test not found" });
    if (source.module !== target.module)
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: `Only a ${MODULE_LABELS[target.module]} module can be copied here`,
      });
    const [attempt] = await tx
      .select({ id: mockAttempts.id })
      .from(mockAttempts)
      .where(eq(mockAttempts.testId, targetId))
      .limit(1);
    if (attempt)
      throw new TRPCError({
        code: "BAD_REQUEST",
        message:
          "Students have already taken this module, so its questions can't be replaced",
      });

    const sections = await tx
      .select()
      .from(mockSections)
      .where(eq(mockSections.testId, sourceId))
      .orderBy(asc(mockSections.sortOrder), asc(mockSections.id));
    const questions = await tx
      .select()
      .from(mockQuestions)
      .where(eq(mockQuestions.testId, sourceId))
      .orderBy(asc(mockQuestions.sortOrder), asc(mockQuestions.id));
    if (questions.length === 0)
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "That test has no questions to copy",
      });

    await tx.delete(mockQuestions).where(eq(mockQuestions.testId, targetId));
    await tx.delete(mockSections).where(eq(mockSections.testId, targetId));
    const sectionIds = new Map<number, number>();
    for (const { id, ...section } of sections) {
      const [result] = await tx
        .insert(mockSections)
        .values({ ...section, testId: targetId });
      sectionIds.set(id, result.insertId);
    }
    for (const { id: _id, ...question } of questions) {
      const sectionId = sectionIds.get(question.sectionId);
      if (!sectionId) continue;
      await tx
        .insert(mockQuestions)
        .values({ ...question, testId: targetId, sectionId });
    }
    // The paper's format and timing belong to the content being copied.
    await tx
      .update(mockTests)
      .set({ format: source.format, durationMinutes: source.durationMinutes })
      .where(eq(mockTests.id, targetId));
    return {
      sections: sections.length,
      questions: questionNumberCount(questions),
    };
  });
}

export async function setTestPublished(testId: number, isPublished: boolean) {
  const database = await db();
  if (isPublished) await assertReadyToPublish(testId);
  await database
    .update(mockTests)
    .set({ isPublished })
    .where(eq(mockTests.id, testId));
}

/**
 * Drafts may be saved with only audio (Listening) or only passages (Reading), or with answers
 * still to fill in, so check before students see one.
 */
async function assertReadyToPublish(testId: number) {
  const test = await getTestTree(testId);
  if (test && isAutoMarkedModule(test.module)) {
    const unanswered = test.sections
      .flatMap(s => s.questions)
      .filter(q => !q.answers?.some(a => a.trim())).length;
    if (unanswered)
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: `Add the answers before publishing: ${unanswered} question${unanswered === 1 ? " has" : "s have"} none`,
      });
  }
  if (test?.module === "reading") {
    if (
      !test.sections.some(s => s.questions.length) ||
      test.sections.some(s => hasRichText(s.content) && !s.questions.length)
    )
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Add questions to every passage before publishing",
      });
    return;
  }
  if (test?.module !== "listening") return;
  const incomplete =
    !test.sections.some(s => s.questions.length) ||
    (test.format === "full" && test.sections.some(s => !s.questions.length));
  if (incomplete)
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Add questions to every part before publishing",
    });
}

// ============================================
// Full tests (one mock test per module)
// ============================================

/** The order modules are taken in the real exam. */
export const FULL_TEST_MODULES: MockModule[] = [
  "listening",
  "reading",
  "writing",
  "speaking",
];

export type TestSetInput = {
  title: string;
  description?: string | null;
  variant: "academic" | "general";
  series?: string | null;
  bookNumber?: number | null;
  testNumber?: number | null;
};

const moduleTitle = (setTitle: string, module: MockModule) =>
  `${setTitle} · ${MODULE_LABELS[module]}`;

/** Full tests, newest first, each with its module tests and their progress. */
export async function listTestSets() {
  const database = await db();
  const sets = await database
    .select()
    .from(mockTestSets)
    .orderBy(
      asc(mockTestSets.sortOrder),
      desc(mockTestSets.createdAt),
      asc(mockTestSets.testNumber)
    );
  const tests = (await listTestsWithStats()).filter(t => t.setId !== null);
  return sets.map(set => ({
    ...set,
    modules: FULL_TEST_MODULES.map(module => {
      const test = tests.find(t => t.setId === set.id && t.module === module);
      return test
        ? {
            module,
            testId: test.id,
            isPublished: test.isPublished,
            questionCount: test.questionCount,
            content: test.content,
            attemptCount: test.attemptCount,
          }
        : {
            module,
            testId: null,
            isPublished: false,
            questionCount: 0,
            content: null,
            attemptCount: 0,
          };
    }),
  }));
}

type Tx = Parameters<
  Parameters<Awaited<ReturnType<typeof db>>["transaction"]>[0]
>[0];

/** Inserts one full test and an empty, unpublished test for each of its four modules. */
async function insertTestSet(tx: Tx, input: TestSetInput, createdAt?: Date) {
  const shared = {
    variant: input.variant,
    series: input.series || null,
    bookNumber: input.series ? (input.bookNumber ?? null) : null,
    testNumber: input.series ? (input.testNumber ?? null) : null,
  };
  const [result] = await tx.insert(mockTestSets).values({
    title: input.title,
    description: input.description ?? null,
    ...shared,
    ...(createdAt ? { createdAt } : {}),
  });
  const setId = result.insertId;
  for (const module of FULL_TEST_MODULES) {
    await tx.insert(mockTests).values({
      setId,
      title: moduleTitle(input.title, module),
      module,
      durationMinutes: DEFAULT_DURATION_MINUTES[module],
      isPublished: false,
      format: "full",
      ...shared,
    });
  }
  return setId;
}

/** Creates the full test and an empty, unpublished test for each of its four modules. */
export async function createTestSet(input: TestSetInput) {
  const database = await db();
  return database.transaction(tx => insertTestSet(tx, input));
}

/**
 * Creates every test of a book (e.g. Cambridge IELTS 18 · Test 1–4) in one go, each with its four
 * modules. Tests of that book and type that already exist are left alone, so adding twice is safe.
 */
export async function createBook(input: {
  series: string;
  bookNumber: number;
  variant: "academic" | "general";
  testCount: number;
}) {
  const series = bookSeries(input.series);
  if (!series)
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Unknown book series",
    });
  const database = await db();
  return database.transaction(async tx => {
    const existing = await tx
      .select({ testNumber: mockTestSets.testNumber })
      .from(mockTestSets)
      .where(
        and(
          eq(mockTestSets.series, series.key),
          eq(mockTestSets.bookNumber, input.bookNumber),
          eq(mockTestSets.variant, input.variant)
        )
      );
    const taken = new Set(existing.map(row => row.testNumber));
    // One timestamp for the whole book keeps its tests together in the list, in test order.
    const createdAt = new Date();
    const created: number[] = [];
    // Cambridge books always have four tests, whatever count was sent.
    const testCount = series.fixedTestCount
      ? series.testsPerBook
      : input.testCount;
    for (let test = 1; test <= testCount; test++) {
      if (taken.has(test)) continue;
      await insertTestSet(
        tx,
        {
          title: bookTestTitle(series.key, input.bookNumber, test),
          variant: input.variant,
          series: series.key,
          bookNumber: input.bookNumber,
          testNumber: test,
        },
        createdAt
      );
      created.push(test);
    }
    const skipped = [...taken]
      .filter((n): n is number => n !== null && n <= testCount)
      .sort((a, b) => a - b);
    return { created, skipped };
  });
}

/** Renames modules whose titles still follow the full test's name. */
export async function updateTestSet(id: number, input: TestSetInput) {
  const database = await db();
  await database.transaction(async tx => {
    const [current] = await tx
      .select()
      .from(mockTestSets)
      .where(eq(mockTestSets.id, id))
      .limit(1);
    if (!current)
      throw new TRPCError({ code: "NOT_FOUND", message: "Test not found" });
    await tx
      .update(mockTestSets)
      .set({
        title: input.title,
        description: input.description ?? null,
        variant: input.variant,
        series: input.series || null,
        bookNumber: input.series ? (input.bookNumber ?? null) : null,
        testNumber: input.series ? (input.testNumber ?? null) : null,
      })
      .where(eq(mockTestSets.id, id));
    if (current.title === input.title) return;
    for (const module of FULL_TEST_MODULES) {
      await tx
        .update(mockTests)
        .set({ title: moduleTitle(input.title, module) })
        .where(
          and(
            eq(mockTests.setId, id),
            eq(mockTests.module, module),
            eq(mockTests.title, moduleTitle(current.title, module))
          )
        );
    }
  });
}

/** Deletes the full test and its module tests, including their attempts. */
export async function deleteTestSet(id: number) {
  const database = await db();
  const tests = await database
    .select({ id: mockTests.id })
    .from(mockTests)
    .where(eq(mockTests.setId, id));
  for (const test of tests) await deleteTest(test.id);
  await database.delete(mockTestSets).where(eq(mockTestSets.id, id));
}

// ============================================
// Attempts
// ============================================

function isExpired(attempt: MockAttempt, now = Date.now()) {
  return (
    attempt.status === "in_progress" &&
    !!attempt.deadlineAt &&
    now > attempt.deadlineAt.getTime() + DEADLINE_GRACE_MS
  );
}

/** For a question-type drill, the ids of the questions it covers; null for a whole test. */
function drillQuestionIds(tree: TestTree, attempt: MockAttempt) {
  return attempt.practiceType
    ? practiceQuestionIds(tree, attempt.practiceType)
    : null;
}

/** Mark objective answers, compute the band, and close the attempt. */
export async function finalizeAttempt(attemptId: number) {
  const database = await db();
  const [attempt] = await database
    .select()
    .from(mockAttempts)
    .where(eq(mockAttempts.id, attemptId))
    .limit(1);
  if (!attempt || attempt.status !== "in_progress") return attempt;
  const test = await getTestTree(attempt.testId);
  const drill = test && drillQuestionIds(test, attempt);
  const questions = (test?.sections ?? [])
    .flatMap(section => section.questions)
    .filter(question => !drill || drill.has(question.id));
  const answers = await database
    .select()
    .from(mockAnswers)
    .where(eq(mockAnswers.attemptId, attemptId));

  let raw = 0;
  let max = 0;
  for (const question of questions) {
    if (!AUTO_MARKED_TYPES.includes(question.type)) continue;
    max += question.points;
    const answer = answers.find(a => a.questionId === question.id);
    const earned = answerScore(
      question.type,
      question.answers,
      answer?.response
    );
    const correct = earned === question.points;
    raw += Math.min(earned, question.points);
    if (answer) {
      await database
        .update(mockAnswers)
        .set({ isCorrect: correct })
        .where(eq(mockAnswers.id, answer.id));
    } else {
      await database.insert(mockAnswers).values({
        attemptId,
        questionId: question.id,
        response: null,
        isCorrect: false,
      });
    }
  }

  const autoMarked = test && isAutoMarkedModule(test.module);
  const now = new Date();
  await database
    .update(mockAttempts)
    .set({
      status: autoMarked ? "graded" : "submitted",
      submittedAt: now,
      rawScore: autoMarked ? raw : null,
      maxScore: autoMarked ? max : null,
      // A question-type drill is too short for a band; it shows the raw score.
      band:
        autoMarked && test && !drill
          ? bandFromRawScore(test.module, test.variant, raw, max).toFixed(1)
          : null,
      gradedAt: autoMarked ? now : null,
      // Writing/Speaking: flag AI marking straight away so the result page shows it as in progress.
      ...(!autoMarked && (await isAiGradingConfigured())
        ? {
            aiEvaluation: {
              status: "pending" as const,
              createdAt: now.toISOString(),
            },
          }
        : {}),
    })
    .where(eq(mockAttempts.id, attemptId));
  if (!autoMarked) queueAiEvaluation(attemptId);

  const [updated] = await database
    .select()
    .from(mockAttempts)
    .where(eq(mockAttempts.id, attemptId))
    .limit(1);
  return updated;
}

/** Fetch an attempt, closing it first if its time ran out while the student was away. */
async function loadAttempt(attemptId: number) {
  const database = await db();
  const [attempt] = await database
    .select()
    .from(mockAttempts)
    .where(eq(mockAttempts.id, attemptId))
    .limit(1);
  if (!attempt) return null;
  return isExpired(attempt) ? finalizeAttempt(attempt.id) : attempt;
}

/** Whose attempt this is. Unlike `getOwnedAttempt`, it never closes an attempt that has run out of time. */
export async function getAttemptUserId(attemptId: number) {
  const database = await db();
  const [attempt] = await database
    .select({ userId: mockAttempts.userId })
    .from(mockAttempts)
    .where(eq(mockAttempts.id, attemptId))
    .limit(1);
  return attempt?.userId ?? null;
}

export async function getOwnedAttempt(attemptId: number, userId: number) {
  const attempt = await loadAttempt(attemptId);
  if (!attempt || attempt.userId !== userId)
    throw new TRPCError({ code: "NOT_FOUND", message: "Attempt not found" });
  return attempt;
}

/**
 * Start (or resume) an attempt. The student picks the mode: "exam" is timed and limited by the
 * test's attempt allowance; "practice" is untimed and unlimited.
 */
export async function startAttempt(
  testId: number,
  userId: number,
  mode: "exam" | "practice",
  /** PRACTICE_TYPES key to drill just those questions (practice only) */
  practiceType: string | null = null
) {
  const database = await db();
  const [test] = await database
    .select()
    .from(mockTests)
    .where(and(eq(mockTests.id, testId), eq(mockTests.isPublished, true)))
    .limit(1);
  if (!test)
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "This test is not available",
    });
  if (SPEAKING_COMING_SOON && test.module === "speaking")
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Speaking tests are coming soon.",
    });
  if (MOCK_TESTS_COMING_SOON && mode === "exam")
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Mock tests are coming soon.",
    });

  if (practiceType) {
    const tree = await getTestTree(testId);
    if (
      mode !== "practice" ||
      practiceTypeInfo(practiceType)?.module !== test.module ||
      !tree ||
      !practiceQuestionIds(tree, practiceType).size
    )
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "This test has no questions of that type",
      });
  }

  const attempts = await database
    .select()
    .from(mockAttempts)
    .where(
      and(eq(mockAttempts.testId, testId), eq(mockAttempts.userId, userId))
    )
    .orderBy(desc(mockAttempts.startedAt));

  for (const attempt of attempts.filter(
    a =>
      a.status === "in_progress" &&
      a.mode === mode &&
      (a.practiceType ?? null) === practiceType
  )) {
    const current = await loadAttempt(attempt.id);
    if (current?.status === "in_progress") return current; // resume
  }

  const examAttempts = attempts.filter(a => a.mode === "exam");
  if (
    mode === "exam" &&
    test.maxAttempts &&
    examAttempts.length >= test.maxAttempts
  ) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "You have used all attempts for this test",
    });
  }

  const now = new Date();
  // Timed exams always have a clock; older tests saved without one use the real IELTS timing.
  const minutes = test.durationMinutes ?? DEFAULT_DURATION_MINUTES[test.module];
  const [result] = await database.insert(mockAttempts).values({
    testId,
    userId,
    mode,
    practiceType,
    startedAt: now,
    deadlineAt:
      mode === "exam" ? new Date(now.getTime() + minutes * 60_000) : null,
  });
  const [created] = await database
    .select()
    .from(mockAttempts)
    .where(eq(mockAttempts.id, result.insertId))
    .limit(1);
  return created;
}

export async function saveAnswers(
  attempt: MockAttempt,
  answers: {
    questionId: number;
    response?: string | null;
    audioUrl?: string | null;
  }[]
) {
  if (attempt.status !== "in_progress")
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "This attempt has already been submitted",
    });
  if (isExpired(attempt))
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Time is up for this attempt",
    });
  const database = await db();
  const tree = await getTestTree(attempt.testId);
  const validIds =
    (tree && drillQuestionIds(tree, attempt)) ??
    new Set(
      (tree?.sections ?? []).flatMap(section =>
        section.questions.map(q => q.id)
      )
    );
  for (const answer of answers) {
    if (!validIds.has(answer.questionId)) continue;
    const values: { response?: string | null; audioUrl?: string | null } = {};
    if (answer.response !== undefined) values.response = answer.response;
    if (answer.audioUrl !== undefined) values.audioUrl = answer.audioUrl;
    await database
      .insert(mockAnswers)
      .values({
        attemptId: attempt.id,
        questionId: answer.questionId,
        ...values,
      })
      .onDuplicateKeyUpdate({
        set: Object.keys(values).length ? values : { response: sql`response` },
      });
  }
}

/** Test content for the exam screen or result page. Correct answers are only included when allowed. */
export async function getAttemptView(
  attempt: MockAttempt,
  options: { revealAnswers: boolean }
) {
  const tree = await getTestTree(attempt.testId);
  if (!tree)
    throw new TRPCError({ code: "NOT_FOUND", message: "Test not found" });
  const database = await db();
  const answers = await database
    .select()
    .from(mockAnswers)
    .where(eq(mockAnswers.attemptId, attempt.id));
  const finished = attempt.status !== "in_progress";
  const reveal = options.revealAnswers && finished;

  // Numbers come from the whole paper, so a drill keeps them (and its completion layouts line up).
  const numbers = questionNumbers(tree.sections);
  const drill = drillQuestionIds(tree, attempt);
  const stripQuestion = (q: MockQuestion) => ({
    ...q,
    number: numbers.get(q.id) ?? 0,
    answers: reveal ? q.answers : null,
    explanation: reveal ? q.explanation : null,
  });

  return {
    attempt,
    serverNow: new Date(),
    test: {
      ...tree,
      sections: tree.sections
        .map(section => ({
          ...section,
          questions: section.questions
            .filter(q => !drill || drill.has(q.id))
            .map(stripQuestion),
        }))
        .filter(section => section.questions.length),
    },
    answers: answers.map(a => ({
      questionId: a.questionId,
      response: a.response,
      audioUrl: a.audioUrl,
      isCorrect: finished ? a.isCorrect : null,
      feedback: finished ? a.feedback : null,
    })),
  };
}

/** The exam screen for a test (published or not) as a student would see it, for admins. Nothing is stored. */
export async function getPreviewView(testId: number) {
  const tree = await getTestTree(testId);
  if (!tree)
    throw new TRPCError({ code: "NOT_FOUND", message: "Test not found" });
  const now = new Date();
  const attempt: MockAttempt = {
    id: 0,
    testId,
    userId: 0,
    status: "in_progress",
    mode: "exam",
    practiceType: null,
    startedAt: now,
    deadlineAt: new Date(
      now.getTime() +
        (tree.durationMinutes ?? DEFAULT_DURATION_MINUTES[tree.module]) * 60_000
    ),
    submittedAt: null,
    rawScore: null,
    maxScore: null,
    band: null,
    criteria: null,
    feedback: null,
    gradedAt: null,
    aiEvaluation: null,
    createdAt: now,
    updatedAt: now,
  };
  return getAttemptView(attempt, { revealAnswers: false });
}

export async function listStudentTests(userId: number) {
  const database = await db();
  const tests = await database
    .select()
    .from(mockTests)
    .where(eq(mockTests.isPublished, true))
    .orderBy(asc(mockTests.sortOrder), desc(mockTests.createdAt));
  const attempts = await database
    .select()
    .from(mockAttempts)
    .where(eq(mockAttempts.userId, userId))
    .orderBy(desc(mockAttempts.startedAt));
  // Only the published tests' structure is needed (not every draft in the database), and it is
  // grouped once so each test doesn't rescan every section and question.
  const testIds = tests.map(test => test.id);
  const sections = testIds.length
    ? await database
        .select({ id: mockSections.id, testId: mockSections.testId })
        .from(mockSections)
        .where(inArray(mockSections.testId, testIds))
        .orderBy(asc(mockSections.sortOrder), asc(mockSections.id))
    : [];
  const questions = testIds.length
    ? await database
        .select({
          id: mockQuestions.id,
          sectionId: mockQuestions.sectionId,
          type: mockQuestions.type,
        })
        .from(mockQuestions)
        .where(inArray(mockQuestions.testId, testIds))
    : [];
  const questionsBySection = new Map<number, typeof questions>();
  for (const q of questions) {
    const list = questionsBySection.get(q.sectionId);
    if (list) list.push(q);
    else questionsBySection.set(q.sectionId, [q]);
  }
  const sectionsByTest = new Map<number, typeof sections>();
  for (const section of sections) {
    const list = sectionsByTest.get(section.testId);
    if (list) list.push(section);
    else sectionsByTest.set(section.testId, [section]);
  }

  return tests.map(test => {
    const tree = {
      module: test.module,
      sections: (sectionsByTest.get(test.id) ?? []).map(section => ({
        questions: questionsBySection.get(section.id) ?? [],
      })),
    };
    const testQuestions = tree.sections.flatMap(section => section.questions);
    const mine = attempts.filter(a => a.testId === test.id && !a.practiceType);
    const bands = mine.map(a => Number(a.band)).filter(Number.isFinite);
    // Students take any test as an exam or as practice; each mode keeps its own progress.
    const stateFor = (mode: "exam" | "practice") => {
      const inMode = mine.filter(a => a.mode === mode);
      const inProgress = inMode.find(
        a => a.status === "in_progress" && !isExpired(a)
      );
      return {
        attemptsUsed: inMode.length,
        attemptsLeft:
          mode === "exam" && test.maxAttempts
            ? Math.max(0, test.maxAttempts - inMode.length)
            : null,
        inProgressAttemptId: inProgress?.id ?? null,
        lastAttempt: inMode[0] ?? null,
      };
    };
    // Question-type drills on this test, keyed by PRACTICE_TYPES key.
    const drills = Object.fromEntries(
      practiceTypesInTest(tree).map(key => {
        const tries = attempts.filter(
          a => a.testId === test.id && a.practiceType === key
        );
        return [
          key,
          {
            questionCount: questionNumberCount(
              testQuestions.filter(q => practiceQuestionIds(tree, key).has(q.id))
            ),
            attemptsUsed: tries.length,
            inProgressAttemptId:
              tries.find(a => a.status === "in_progress" && !isExpired(a))
                ?.id ?? null,
            lastAttempt: tries[0] ?? null,
          },
        ];
      })
    );
    const inProgress = mine.find(
      a => a.status === "in_progress" && !isExpired(a)
    );
    return {
      ...test,
      durationMinutes:
        test.durationMinutes ?? DEFAULT_DURATION_MINUTES[test.module],
      questionCount: questionNumberCount(
        tree.sections.flatMap(section => section.questions)
      ),
      drills,
      attemptsUsed: mine.length,
      bestBand: bands.length ? Math.max(...bands) : null,
      inProgressAttemptId: inProgress?.id ?? null,
      lastAttempt: mine[0] ?? null,
      modes: { exam: stateFor("exam"), practice: stateFor("practice") },
    };
  });
}

/** Student-facing course and batch details, linked to a verified enrollment by email. */
export async function getStudentBatch(userId: number) {
  const database = await db();
  const [user] = await database
    .select({ email: appUsers.email })
    .from(appUsers)
    .where(eq(appUsers.id, userId))
    .limit(1);
  if (!user?.email) return null;

  const [record] = await database
    .select({
      enrollment: {
        id: enrollments.id,
        studentId: enrollments.studentId,
        status: enrollments.status,
        verifiedAt: enrollments.verifiedAt,
      },
      batch: {
        id: batches.id,
        name: batches.name,
        startDate: batches.startDate,
        maxCapacity: batches.maxCapacity,
        currentCount: batchEnrolledCount,
        isOpen: batches.isOpen,
        isActive: batches.isActive,
      },
      course: {
        id: courses.id,
        name: courses.name,
        nameEn: courses.nameEn,
        duration: courses.duration,
        schedule: courses.schedule,
        instructorName: courses.instructorName,
        imageUrl: courses.imageUrl,
      },
    })
    .from(enrollments)
    .leftJoin(batches, eq(batches.id, enrollments.batchId))
    .leftJoin(courses, eq(courses.id, enrollments.courseId))
    .where(
      and(
        eq(enrollments.studentEmail, user.email),
        eq(enrollments.status, "verified")
      )
    )
    .orderBy(desc(enrollments.verifiedAt), desc(enrollments.createdAt))
    .limit(1);

  return record ?? null;
}

export async function listLearningResources() {
  const database = await db();
  return database
    .select({
      resource: learningResources,
      batch: { id: batches.id, name: batches.name },
    })
    .from(learningResources)
    .leftJoin(batches, eq(batches.id, learningResources.batchId))
    .orderBy(
      asc(learningResources.sortOrder),
      desc(learningResources.createdAt)
    );
}

export async function listStudentResources(userId: number) {
  const database = await db();
  const assignment = await getStudentBatch(userId);
  const visibility = assignment?.batch?.id
    ? or(
        isNull(learningResources.batchId),
        eq(learningResources.batchId, assignment.batch.id)
      )
    : isNull(learningResources.batchId);
  return database
    .select({
      resource: learningResources,
      batch: { id: batches.id, name: batches.name },
    })
    .from(learningResources)
    .leftJoin(batches, eq(batches.id, learningResources.batchId))
    .where(and(eq(learningResources.isActive, true), visibility))
    .orderBy(
      asc(learningResources.sortOrder),
      desc(learningResources.createdAt)
    );
}

export async function getLearningResource(id: number) {
  const database = await db();
  const [row] = await database
    .select()
    .from(learningResources)
    .where(eq(learningResources.id, id))
    .limit(1);
  return row ?? null;
}

export async function createLearningResource(data: InsertLearningResource) {
  const database = await db();
  const [result] = await database.insert(learningResources).values(data);
  return { id: result.insertId };
}

export async function updateLearningResource(
  id: number,
  data: Partial<InsertLearningResource>
) {
  const database = await db();
  await database
    .update(learningResources)
    .set(data)
    .where(eq(learningResources.id, id));
  return { success: true } as const;
}

export async function deleteLearningResource(id: number) {
  const database = await db();
  await database.delete(learningResources).where(eq(learningResources.id, id));
  return { success: true } as const;
}

export async function listVocabulary(activeOnly = false) {
  const database = await db();
  return database
    .select()
    .from(vocabularyWords)
    .where(activeOnly ? eq(vocabularyWords.isActive, true) : undefined)
    .orderBy(asc(vocabularyWords.sortOrder), asc(vocabularyWords.word));
}

export async function createVocabularyWord(data: InsertVocabularyWord) {
  const database = await db();
  const [result] = await database.insert(vocabularyWords).values(data);
  return { id: result.insertId };
}

export async function updateVocabularyWord(
  id: number,
  data: Partial<InsertVocabularyWord>
) {
  const database = await db();
  await database
    .update(vocabularyWords)
    .set(data)
    .where(eq(vocabularyWords.id, id));
  return { success: true } as const;
}

export async function deleteVocabularyWord(id: number) {
  const database = await db();
  await database.delete(vocabularyWords).where(eq(vocabularyWords.id, id));
  return { success: true } as const;
}

export async function listAttempts(filter: {
  userId?: number;
  testId?: number;
  status?: MockAttempt["status"];
}) {
  const database = await db();
  const conditions = [];
  if (filter.userId) conditions.push(eq(mockAttempts.userId, filter.userId));
  if (filter.testId) conditions.push(eq(mockAttempts.testId, filter.testId));
  if (filter.status) conditions.push(eq(mockAttempts.status, filter.status));
  return database
    .select({
      attempt: mockAttempts,
      test: {
        id: mockTests.id,
        title: mockTests.title,
        module: mockTests.module,
      },
      student: { id: appUsers.id, name: appUsers.name, email: appUsers.email },
    })
    .from(mockAttempts)
    .innerJoin(mockTests, eq(mockTests.id, mockAttempts.testId))
    .leftJoin(appUsers, eq(appUsers.id, mockAttempts.userId))
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(mockAttempts.startedAt))
    .limit(500);
}

/** Removes one attempt with all its answers. Uploaded recordings stay in the media library. */
export async function deleteAttempt(attemptId: number) {
  const database = await db();
  await database.transaction(async tx => {
    await tx.delete(mockAnswers).where(eq(mockAnswers.attemptId, attemptId));
    await tx.delete(mockAttempts).where(eq(mockAttempts.id, attemptId));
  });
}

export async function getAttemptForAdmin(attemptId: number) {
  const attempt = await loadAttempt(attemptId);
  if (!attempt)
    throw new TRPCError({ code: "NOT_FOUND", message: "Attempt not found" });
  const view = await getAttemptView(attempt, { revealAnswers: true });
  const database = await db();
  const [student] = await database
    .select({ id: appUsers.id, name: appUsers.name, email: appUsers.email })
    .from(appUsers)
    .where(eq(appUsers.id, attempt.userId))
    .limit(1);
  return { ...view, student: student ?? null };
}

export async function gradeAttempt(input: {
  attemptId: number;
  criteria?: Record<string, number> | null;
  band?: number | null;
  feedback?: string | null;
  answerFeedback?: { questionId: number; feedback: string | null }[];
}) {
  const attempt = await loadAttempt(input.attemptId);
  if (!attempt)
    throw new TRPCError({ code: "NOT_FOUND", message: "Attempt not found" });
  if (attempt.status === "in_progress")
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "The student has not submitted yet",
    });

  const database = await db();
  for (const item of input.answerFeedback ?? []) {
    await database
      .insert(mockAnswers)
      .values({
        attemptId: attempt.id,
        questionId: item.questionId,
        feedback: item.feedback,
      })
      .onDuplicateKeyUpdate({ set: { feedback: item.feedback } });
  }

  const band =
    input.criteria && Object.keys(input.criteria).length
      ? overallFromCriteria(input.criteria)
      : (input.band ?? (attempt.band ? Number(attempt.band) : null));

  await database
    .update(mockAttempts)
    .set({
      status: "graded",
      criteria: input.criteria ?? attempt.criteria,
      band: band === null ? null : band.toFixed(1),
      feedback: input.feedback ?? attempt.feedback,
      gradedAt: new Date(),
      // A mentor's grade replaces any AI grade shown to the student.
      ...(attempt.aiEvaluation?.applied
        ? { aiEvaluation: { ...attempt.aiEvaluation, applied: false } }
        : {}),
    })
    .where(eq(mockAttempts.id, attempt.id));
}

export type TestTree = NonNullable<Awaited<ReturnType<typeof getTestTree>>>;
export type { MockTest };

// ============================================
// User accounts and student-specific account data
// ============================================

export async function listUsers() {
  const database = await db();
  const users = await database
    .select({
      id: appUsers.id,
      name: appUsers.name,
      email: appUsers.email,
      role: appUsers.role,
      avatarUrl: appUsers.avatarUrl,
      isActive: appUsers.isActive,
      createdAt: appUsers.createdAt,
      lastSignedIn: appUsers.lastSignedIn,
    })
    .from(appUsers)
    .orderBy(desc(appUsers.createdAt));
  const stats = await database
    .select({
      userId: mockAttempts.userId,
      attempts: sql<number>`count(*)`,
      best: sql<string | null>`max(cast(${mockAttempts.band} as decimal(3,1)))`,
    })
    .from(mockAttempts)
    .groupBy(mockAttempts.userId);
  return users.map(user => {
    const result = stats.find(row => row.userId === user.id);
    return {
      ...user,
      attempts: Number(result?.attempts ?? 0),
      bestBand: result?.best ? Number(result.best) : null,
    };
  });
}

/**
 * Removes a user with their test attempts and answers. Enrollment and payment records keep
 * the name and email they were made with, so the accounts books stay complete.
 */
export async function deleteUser(userId: number) {
  const database = await db();
  await database.transaction(async tx => {
    const attempts = await tx
      .select({ id: mockAttempts.id })
      .from(mockAttempts)
      .where(eq(mockAttempts.userId, userId));
    if (attempts.length)
      await tx.delete(mockAnswers).where(
        inArray(
          mockAnswers.attemptId,
          attempts.map(attempt => attempt.id)
        )
      );
    await tx.delete(mockAttempts).where(eq(mockAttempts.userId, userId));
    await tx.delete(appUsers).where(eq(appUsers.id, userId));
  });
}

export async function updateUser(
  id: number,
  values: {
    name?: string | null;
    email?: string;
    role?: AppRole;
    isActive?: boolean;
    passwordHash?: string;
    targetBand?: string | null;
  }
) {
  const database = await db();
  const [user] = await database
    .select({ id: appUsers.id })
    .from(appUsers)
    .where(eq(appUsers.id, id))
    .limit(1);
  if (!user)
    throw new TRPCError({ code: "NOT_FOUND", message: "User not found" });
  await database.update(appUsers).set(values).where(eq(appUsers.id, id));
}

/**
 * Change an account's sign-in email. Enrollments are linked to students by email
 * (batch, profile, payments), so they move to the new address in the same transaction.
 */
export async function changeUserEmail(id: number, newEmail: string) {
  const database = await db();
  const email = newEmail.trim().toLowerCase();
  await database.transaction(async tx => {
    const [user] = await tx
      .select({ id: appUsers.id, email: appUsers.email })
      .from(appUsers)
      .where(eq(appUsers.id, id))
      .limit(1);
    if (!user)
      throw new TRPCError({ code: "NOT_FOUND", message: "User not found" });
    if (user.email === email) return;
    const [taken] = await tx
      .select({ id: appUsers.id })
      .from(appUsers)
      .where(eq(appUsers.email, email))
      .limit(1);
    if (taken)
      throw new TRPCError({
        code: "CONFLICT",
        message: "Another account already uses this email",
      });
    await tx.update(appUsers).set({ email }).where(eq(appUsers.id, id));
    await tx
      .update(enrollments)
      .set({ studentEmail: email })
      .where(sql`lower(${enrollments.studentEmail}) = ${user.email}`);
  });
}

export async function listStudents() {
  const database = await db();
  const students = await database
    .select({
      id: appUsers.id,
      name: appUsers.name,
      email: appUsers.email,
      isActive: appUsers.isActive,
      createdAt: appUsers.createdAt,
      lastSignedIn: appUsers.lastSignedIn,
    })
    .from(appUsers)
    .where(eq(appUsers.role, "student"))
    .orderBy(desc(appUsers.createdAt));
  const stats = await database
    .select({
      userId: mockAttempts.userId,
      attempts: sql<number>`count(*)`,
      best: sql<string | null>`max(cast(${mockAttempts.band} as decimal(3,1)))`,
    })
    .from(mockAttempts)
    .groupBy(mockAttempts.userId);
  return students.map(student => {
    const s = stats.find(row => row.userId === student.id);
    return {
      ...student,
      attempts: Number(s?.attempts ?? 0),
      bestBand: s?.best ? Number(s.best) : null,
    };
  });
}

export async function updateStudent(
  id: number,
  values: {
    name?: string | null;
    email?: string;
    isActive?: boolean;
    passwordHash?: string;
    avatarUrl?: string | null;
    targetBand?: string | null;
  }
) {
  const database = await db();
  const [student] = await database
    .select({ id: appUsers.id })
    .from(appUsers)
    .where(and(eq(appUsers.id, id), eq(appUsers.role, "student")))
    .limit(1);
  if (!student)
    throw new TRPCError({ code: "NOT_FOUND", message: "Student not found" });
  await database.update(appUsers).set(values).where(eq(appUsers.id, id));
}

/**
 * A student's enrollments, newest first, found by their login email.
 * Online checkouts that were started but never paid (transactionId "bkash:…") are left out.
 */
export async function getStudentEnrollments(email: string) {
  const database = await db();
  return database
    .select({
      id: enrollments.id,
      status: enrollments.status,
      studentMobile: enrollments.studentMobile,
      paymentMethod: enrollments.paymentMethod,
      paymentAmount: enrollments.paymentAmount,
      transactionId: enrollments.transactionId,
      studentId: enrollments.studentId,
      createdAt: enrollments.createdAt,
      verifiedAt: enrollments.verifiedAt,
      courseName: courses.name,
      courseNameEn: courses.nameEn,
      batchName: batches.name,
    })
    .from(enrollments)
    .leftJoin(courses, eq(courses.id, enrollments.courseId))
    .leftJoin(batches, eq(batches.id, enrollments.batchId))
    .where(
      and(
        eq(enrollments.studentEmail, email.trim().toLowerCase()),
        not(like(enrollments.transactionId, "bkash:%"))
      )
    )
    .orderBy(desc(enrollments.createdAt));
}

/** Students have no phone field of their own; their mobile lives on their enrollments, where admins see it. */
export async function updateStudentMobile(email: string, mobile: string) {
  const database = await db();
  const result = await database
    .update(enrollments)
    .set({ studentMobile: mobile })
    .where(eq(enrollments.studentEmail, email.trim().toLowerCase()));
  return result[0].affectedRows;
}
