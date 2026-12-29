/**
 * IELTS mock test rules shared by the server (marking) and the client (labels, previews).
 */

export type MockModule = "reading" | "listening" | "writing" | "speaking";
export type MockVariant = "academic" | "general";
export type MockQuestionType =
  | "mcq"
  | "tfng"
  | "ynng"
  | "short_answer"
  | "writing"
  | "speaking"
  | "one_choice"
  | "two_choices"
  | "three_choices"
  | "four_choices"
  | "five_choices"
  | "matching"
  | "matching_features"
  | "matching_information"
  | "matching_sentence_endings"
  | "matching_headings"
  | "map_labeling"
  | "plan_labeling"
  | "visual_labeling"
  | "diagram_labeling"
  | "form_completion"
  | "note_completion"
  | "table_completion"
  | "flow_chart_completion"
  | "summary_completion"
  | "sentence_completion"
  | "short_answers";

/**
 * While true, Speaking is hidden from students; the Super Admin sees it as "Coming soon".
 * Nobody can start Speaking tests.
 * Admins can still build and grade them. Set to false to open Speaking to students.
 */
export const SPEAKING_COMING_SOON = true;

/**
 * While true, Mock tests are hidden from students; the Super Admin sees the page as "Coming soon".
 * No new timed exam can be started. Practice is unaffected. Set to false to open Mock tests to students.
 */
export const MOCK_TESTS_COMING_SOON = true;

/**
 * While true, the My batch page is hidden from students; the Super Admin still sees it.
 * Set to false to show it to students.
 */
export const MY_BATCH_HIDDEN = true;

/**
 * While true, the "Resource files" tab on the Resources page and its files are closed to
 * students; the Super Admin still sees them. Vocabulary and Listening stay open to everyone.
 * Set to false to open the files to students.
 */
export const RESOURCE_FILES_HIDDEN = true;

export const MODULE_LABELS: Record<MockModule, string> = {
  reading: "Reading",
  listening: "Listening",
  writing: "Writing",
  speaking: "Speaking",
};

/** Real IELTS timings, used as defaults when an admin creates a timed test. */
export const DEFAULT_DURATION_MINUTES: Record<MockModule, number> = {
  reading: 60,
  listening: 30,
  writing: 60,
  speaking: 15,
};

export const QUESTION_TYPE_LABELS: Record<MockQuestionType, string> = {
  mcq: "Multiple choice / matching",
  tfng: "True / False / Not Given",
  ynng: "Yes / No / Not Given",
  short_answer: "Short answer / completion",
  writing: "Writing task",
  speaking: "Speaking prompt",
  one_choice: "One Choice",
  two_choices: "Two Choices",
  three_choices: "Three Choices",
  four_choices: "Four Choices",
  five_choices: "Five Choices",
  matching: "Matching",
  matching_features: "Matching Features",
  matching_information: "Matching Information",
  matching_sentence_endings: "Matching Sentence Endings",
  matching_headings: "Matching Headings",
  map_labeling: "Map Labeling",
  plan_labeling: "Plan Labeling",
  visual_labeling: "Visual Labeling",
  diagram_labeling: "Diagram Labeling",
  form_completion: "Form Completion",
  note_completion: "Note Completion",
  table_completion: "Table Completion",
  flow_chart_completion: "Flow Chart Completion",
  summary_completion: "Summary Completion",
  sentence_completion: "Sentence Completion",
  short_answers: "Short Answers",
};

export const LISTENING_QUESTION_TYPES = [
  "one_choice",
  "two_choices",
  "three_choices",
  "four_choices",
  "five_choices",
  "matching",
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
] as const satisfies readonly MockQuestionType[];

export const READING_QUESTION_TYPES = [
  "one_choice",
  "two_choices",
  "three_choices",
  "four_choices",
  "five_choices",
  "ynng",
  "tfng",
  "matching_features",
  "matching_information",
  "matching_sentence_endings",
  "matching_headings",
  "diagram_labeling",
  "note_completion",
  "table_completion",
  "flow_chart_completion",
  "summary_completion",
  "sentence_completion",
  "short_answers",
] as const satisfies readonly MockQuestionType[];

/** Question types a full test offers when building a part or passage. */
export const BUILDER_QUESTION_TYPES = {
  listening: LISTENING_QUESTION_TYPES,
  reading: READING_QUESTION_TYPES,
} as const;

export const READING_TYPE_INSTRUCTIONS: Partial<
  Record<MockQuestionType, string>
> = {
  one_choice: "Choose the correct letter, A, B, C or D.",
  two_choices: "Choose TWO letters, A–E.",
  three_choices: "Choose THREE letters, A–G.",
  four_choices: "Choose FOUR letters, A–H.",
  five_choices: "Choose FIVE letters, A–I.",
  ynng: "Do the following statements agree with the claims of the writer in the reading passage?\n\nYES if the statement agrees with the claims of the writer\nNO if the statement contradicts the claims of the writer\nNOT GIVEN if it is impossible to say what the writer thinks about this",
  tfng: "Do the following statements agree with the information given in the reading passage?\n\nTRUE if the statement agrees with the information\nFALSE if the statement contradicts the information\nNOT GIVEN if there is no information on this",
  matching_features:
    "Look at the following statements and the list of people below.\n\nMatch each statement with the correct person, A, B, C or D.\n\nNB You may use any letter more than once.",
  matching_information:
    "Reading Passage 1 has seven paragraphs, A–G.\n\nWhich paragraph contains the following information?",
  matching_sentence_endings:
    "Complete each sentence with the correct ending, A–F, below.",
  matching_headings:
    "Choose the correct heading for each section from the list of headings below.",
  diagram_labeling:
    "Label the diagram below.\n\nChoose **ONE WORD ONLY** from the passage for each answer.",
  note_completion:
    "Complete the notes below. Choose ONE WORD ONLY from the passage for each answer.",
  table_completion:
    "Complete the table below. Choose ONE WORD ONLY from the passage for each answer.",
  flow_chart_completion:
    "Complete the flow-chart below. Choose ONE WORD ONLY from the passage for each answer.",
  summary_completion:
    "Complete the summary below. Choose ONE WORD ONLY from the passage for each answer.",
  sentence_completion:
    "Complete the sentences below. Choose ONE WORD ONLY from the passage for each answer.",
  short_answers:
    "Answer the questions below. Choose NO MORE THAN THREE WORDS from the passage for each answer.",
};

export const LISTENING_TYPE_INSTRUCTIONS: Partial<
  Record<MockQuestionType, string>
> = {
  one_choice: "Choose the correct letter, A, B or C.",
  two_choices: "Choose TWO letters.",
  three_choices: "Choose THREE letters.",
  four_choices: "Choose FOUR letters.",
  five_choices: "Choose FIVE letters.",
  matching:
    "Match each item with the correct option. Choose the correct letter.",
  map_labeling: "Label the map below. Choose the correct letter.",
  plan_labeling: "Label the plan below. Choose the correct letter.",
  visual_labeling: "Label the visual below. Choose the correct letter.",
  diagram_labeling: "Label the diagram below. Choose the correct letter.",
  form_completion:
    "Complete the form below. Write NO MORE THAN TWO WORDS AND/OR A NUMBER for each answer.",
  note_completion:
    "Complete the notes below. Write NO MORE THAN TWO WORDS AND/OR A NUMBER for each answer.",
  table_completion:
    "Complete the table below. Write NO MORE THAN TWO WORDS AND/OR A NUMBER for each answer.",
  flow_chart_completion:
    "Complete the flow chart below. Write NO MORE THAN TWO WORDS AND/OR A NUMBER for each answer.",
  summary_completion:
    "Complete the summary below. Write NO MORE THAN TWO WORDS AND/OR A NUMBER for each answer.",
  sentence_completion:
    "Complete the sentences below. Write NO MORE THAN TWO WORDS AND/OR A NUMBER for each answer.",
  short_answers:
    "Answer the questions below. Write NO MORE THAN TWO WORDS AND/OR A NUMBER for each answer.",
};

export const CHOICE_SELECTION_COUNTS: Partial<
  Record<MockQuestionType, number>
> = {
  mcq: 1,
  one_choice: 1,
  two_choices: 2,
  three_choices: 3,
  four_choices: 4,
  five_choices: 5,
  matching: 1,
  matching_features: 1,
  matching_information: 1,
  matching_sentence_endings: 1,
  matching_headings: 1,
  map_labeling: 1,
  plan_labeling: 1,
  visual_labeling: 1,
  diagram_labeling: 1,
};

export const COMPLETION_TYPES: MockQuestionType[] = [
  "short_answer",
  "form_completion",
  "note_completion",
  "table_completion",
  "flow_chart_completion",
  "summary_completion",
  "sentence_completion",
  "short_answers",
];

/**
 * Completion types that may offer a lettered word list: students drag a letter into each
 * box instead of writing words.
 */
export function hasOptionBox(type: MockQuestionType) {
  return type === "flow_chart_completion" || type === "summary_completion";
}

export function choiceSelectionCount(type: MockQuestionType) {
  return CHOICE_SELECTION_COUNTS[type] ?? 0;
}

export function isCompletionType(type: MockQuestionType) {
  return COMPLETION_TYPES.includes(type);
}

export const FIXED_CHOICES: Partial<Record<MockQuestionType, string[]>> = {
  tfng: ["TRUE", "FALSE", "NOT GIVEN"],
  ynng: ["YES", "NO", "NOT GIVEN"],
};

/** Which question types each module may contain. */
export const MODULE_QUESTION_TYPES: Record<MockModule, MockQuestionType[]> = {
  reading: [...READING_QUESTION_TYPES, "mcq", "short_answer"],
  listening: [...LISTENING_QUESTION_TYPES, "mcq", "short_answer"],
  writing: ["writing"],
  speaking: ["speaking"],
};

export const AUTO_MARKED_TYPES: MockQuestionType[] = [
  "mcq",
  "tfng",
  "ynng",
  "short_answer",
  ...LISTENING_QUESTION_TYPES,
  ...READING_QUESTION_TYPES,
];

export function isAutoMarkedModule(module: MockModule) {
  return module === "reading" || module === "listening";
}

/** Band descriptors examiners mark Writing and Speaking against. */
export const GRADING_CRITERIA: Record<"writing" | "speaking", string[]> = {
  writing: [
    "Task Achievement / Response",
    "Coherence & Cohesion",
    "Lexical Resource",
    "Grammatical Range & Accuracy",
  ],
  speaking: [
    "Fluency & Coherence",
    "Lexical Resource",
    "Grammatical Range & Accuracy",
    "Pronunciation",
  ],
};

export const BAND_OPTIONS = Array.from({ length: 19 }, (_, i) => i * 0.5); // 0 … 9

/** Option letters for multiple choice: A, B, C … */
export function optionLetter(index: number) {
  return String.fromCharCode(65 + index);
}

const ROMAN = [
  "i",
  "ii",
  "iii",
  "iv",
  "v",
  "vi",
  "vii",
  "viii",
  "ix",
  "x",
  "xi",
  "xii",
  "xiii",
  "xiv",
  "xv",
  "xvi",
  "xvii",
  "xviii",
  "xix",
  "xx",
];

/** Matching Headings lists its headings as i, ii, iii… as in the paper; every other list uses A, B, C… */
export function optionKey(type: MockQuestionType, index: number) {
  return type === "matching_headings"
    ? (ROMAN[index] ?? String(index + 1))
    : optionLetter(index);
}

/** Position of an option key ("B", "iv") in the option list, or -1. */
export function optionIndex(type: MockQuestionType, key: string) {
  if (type === "matching_headings")
    return ROMAN.indexOf(key.trim().toLowerCase());
  const code = key.trim().toUpperCase().charCodeAt(0) - 65;
  return key.trim().length === 1 && code >= 0 ? code : -1;
}

/** A map or plan list may use its own codes instead of A, B, C: "CL. Computer Laboratory". */
export const hasOwnCodes = (type: MockQuestionType) =>
  type === "map_labeling" || type === "plan_labeling";

/** The code and name of a list entry; plain letters ("A") have no code of their own. */
export function splitCodedOption(option: string) {
  const dot = option.indexOf(".");
  return dot < 0
    ? { code: "", name: option }
    : {
        code: option.slice(0, dot).trim(),
        name: option.slice(dot + 1).replace(/^ /, ""),
      };
}

/** What students choose for each option (the answer key), with the text listed beside it. */
export function optionEntries(type: MockQuestionType, options: string[]) {
  const coded =
    hasOwnCodes(type) && options.every(option => splitCodedOption(option).code);
  return options.map((option, index) => {
    if (!coded) return { key: optionKey(type, index), text: option };
    const { code, name } = splitCodedOption(option);
    return { key: code, text: name };
  });
}

/** An answer as shown in the review: "CL. Computer Laboratory", or just "A" on a map. */
export function answerLabel(
  type: MockQuestionType,
  options: string[] | null | undefined,
  value: string
) {
  const entry = optionEntries(type, options ?? []).find(
    ({ key }) => key.toLowerCase() === value.trim().toLowerCase()
  );
  const text = entry?.text ?? "";
  return text && text !== value ? `${value}. ${text}` : value;
}

/**
 * A choice question's picture ("Which picture shows…?") is kept at the end of its prompt as an
 * <img> tag, which the media library already recognises as using the file.
 */
const PROMPT_PICTURE = /\n?<img src="([^"]*)">$/;

export function splitPrompt(prompt: string) {
  const match = PROMPT_PICTURE.exec(prompt);
  return match
    ? { text: prompt.slice(0, match.index), picture: match[1]! }
    : { text: prompt, picture: "" };
}

export const joinPrompt = (text: string, picture: string) =>
  picture ? `${text}\n<img src="${picture}">` : text;

/** Lower-case, trim, collapse spaces and strip surrounding punctuation. */
export function normalizeAnswer(value: string) {
  return value
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[\s.,;:!?"'()]+|[\s.,;:!?"'()]+$/g, "");
}

export function isAnswerCorrect(
  type: MockQuestionType,
  accepted: string[] | null | undefined,
  response: string | null | undefined
) {
  const required = choiceSelectionCount(type);
  return (
    answerScore(type, accepted, response) === (required > 1 ? required : 1)
  );
}

/** Number of marks earned by an auto-marked answer (multi-select awards partial credit). */
export function answerScore(
  type: MockQuestionType,
  accepted: string[] | null | undefined,
  response: string | null | undefined
) {
  if (!response || !accepted?.length) return 0;
  if (choiceSelectionCount(type) > 1) {
    const selected = new Set(
      response.split(",").map(normalizeAnswer).filter(Boolean)
    );
    const expected = new Set(accepted.map(normalizeAnswer).filter(Boolean));
    return Array.from(selected).filter(answer => expected.has(answer)).length;
  }
  const given = normalizeAnswer(response);
  if (!given) return 0;
  return accepted.some(answer => normalizeAnswer(answer) === given) ? 1 : 0;
}

/**
 * Official-style raw score (out of 40) → band tables.
 * Each entry is [minimum correct answers, band]; the first match wins.
 */
const LISTENING_TABLE: [number, number][] = [
  [39, 9],
  [37, 8.5],
  [35, 8],
  [32, 7.5],
  [30, 7],
  [26, 6.5],
  [23, 6],
  [18, 5.5],
  [16, 5],
  [13, 4.5],
  [10, 4],
  [8, 3.5],
  [6, 3],
  [4, 2.5],
  [2, 2],
  [1, 1],
];
const ACADEMIC_READING_TABLE: [number, number][] = [
  [39, 9],
  [37, 8.5],
  [35, 8],
  [33, 7.5],
  [30, 7],
  [27, 6.5],
  [23, 6],
  [19, 5.5],
  [15, 5],
  [13, 4.5],
  [10, 4],
  [8, 3.5],
  [6, 3],
  [4, 2.5],
  [2, 2],
  [1, 1],
];
const GENERAL_READING_TABLE: [number, number][] = [
  [40, 9],
  [39, 8.5],
  [37, 8],
  [36, 7.5],
  [34, 7],
  [32, 6.5],
  [30, 6],
  [27, 5.5],
  [23, 5],
  [19, 4.5],
  [15, 4],
  [12, 3.5],
  [9, 3],
  [6, 2.5],
  [3, 2],
  [1, 1],
];

/**
 * Convert a raw score to a band. Tests with fewer or more than 40 marks are
 * scaled to 40 first, so the result is an estimate for shorter practice tests.
 */
export function bandFromRawScore(
  module: MockModule,
  variant: MockVariant,
  correct: number,
  total: number
): number {
  if (total <= 0) return 0;
  const outOf40 = Math.round(
    (Math.max(0, Math.min(correct, total)) / total) * 40
  );
  const table =
    module === "listening"
      ? LISTENING_TABLE
      : variant === "general"
        ? GENERAL_READING_TABLE
        : ACADEMIC_READING_TABLE;
  return table.find(([min]) => outOf40 >= min)?.[1] ?? 0;
}

/** IELTS rounding: averages ending in .25 round up to .5, .75 up to the next whole band. */
export function roundToBand(value: number) {
  return Math.round(value * 2) / 2;
}

export function overallFromCriteria(criteria: Record<string, number>) {
  const values = Object.values(criteria).filter(v => Number.isFinite(v));
  if (!values.length) return null;
  return roundToBand(values.reduce((sum, v) => sum + v, 0) / values.length);
}

export function formatBand(band: number | string | null | undefined) {
  if (band === null || band === undefined || band === "") return "—";
  const n = typeof band === "string" ? Number(band) : band;
  return Number.isFinite(n) ? n.toFixed(1) : String(band);
}

export function countWords(text: string | null | undefined) {
  return text?.trim() ? text.trim().split(/\s+/).length : 0;
}

// ============================================
// Book series (Cambridge IELTS 1–21) and answer-sheet tests
// ============================================

export type MockFormat = "full" | "answer_sheet";

export const CAMBRIDGE = {
  key: "cambridge",
  label: "Cambridge IELTS",
  books: 21,
  testsPerBook: 4,
  /** Every Cambridge book has exactly four tests, so adding a book never asks how many. */
  fixedTestCount: true,
} as const;

export const PRACTICE_PLUS = {
  key: "practice_plus",
  label: "IELTS Practice Tests Plus",
  books: 3,
  testsPerBook: 6,
} as const;

export const OFFICIAL_GUIDE = {
  key: "official_guide",
  label: "The Official Cambridge Guide to IELTS",
  books: 1,
  testsPerBook: 8,
  singleBook: true,
} as const;

export type BookSeries = {
  key: string;
  label: string;
  /** One book, no volume numbers: stored as book 1 and titled without a number. */
  singleBook?: boolean;
  /** Highest book number offered in pickers. */
  books: number;
  /** Tests created when a whole book is added (can be changed when adding, unless fixed). */
  testsPerBook: number;
  fixedTestCount?: boolean;
};

/** Published practice-test books a test can come from. Stored in mock_tests/mock_test_sets.series. */
export const BOOK_SERIES: readonly BookSeries[] = [
  CAMBRIDGE,
  PRACTICE_PLUS,
  OFFICIAL_GUIDE,
];
export const BOOK_SERIES_KEYS = BOOK_SERIES.map(series => series.key) as [
  string,
  ...string[],
];

export function bookSeries(key: string | null | undefined) {
  return BOOK_SERIES.find(series => series.key === key) ?? null;
}

/** "Cambridge IELTS 18", or just the title for a one-book series. */
export function bookTitle(seriesKey: string, book: number) {
  const series = bookSeries(seriesKey);
  if (!series) return `${seriesKey} ${book}`;
  return series.singleBook ? series.label : `${series.label} ${book}`;
}

/** "Cambridge IELTS 18 · Test 2" */
export function bookTestTitle(seriesKey: string, book: number, test: number) {
  return `${bookTitle(seriesKey, book)} · Test ${test}`;
}

export function cambridgeTitle(book: number, test: number, module: MockModule) {
  return seriesModuleTitle(CAMBRIDGE.key, book, test, module);
}

/** "Cambridge IELTS 18 · Test 2 · Listening" */
export function seriesModuleTitle(
  seriesKey: string,
  book: number,
  test: number,
  module: MockModule
) {
  return `${bookTestTitle(seriesKey, book, test)} · ${MODULE_LABELS[module]}`;
}

/** Question-number ranges for each part/passage of a standard 40-question paper. */
export const PAPER_LAYOUT: Record<
  "listening" | "reading",
  { title: string; from: number; to: number }[]
> = {
  listening: [
    { title: "Part 1", from: 1, to: 10 },
    { title: "Part 2", from: 11, to: 20 },
    { title: "Part 3", from: 21, to: 30 },
    { title: "Part 4", from: 31, to: 40 },
  ],
  reading: [
    { title: "Passage 1", from: 1, to: 13 },
    { title: "Passage 2", from: 14, to: 26 },
    { title: "Passage 3", from: 27, to: 40 },
  ],
};

/**
 * Most questions one part or passage may hold. A Listening part is usually 10 and a Reading passage
 * 13 or 14, but older books vary more (13 in a part, 15 in a passage), so there is room to spare:
 * the paper's total is what holds.
 */
export const SECTION_CAPACITY = 20;
/** A paper is normally 40 questions, but some older books print 41 or 42. */
export const MAX_PAPER_QUESTIONS = 45;

/**
 * How many questions the part at `index` may hold, given how many each part has now:
 * its own capacity, and never more than the paper's maximum in total.
 */
export function sectionLimit(counts: number[], index: number) {
  const elsewhere = counts.reduce(
    (sum, count, at) => (at === index ? sum : sum + count),
    0
  );
  return Math.max(
    0,
    Math.min(SECTION_CAPACITY, MAX_PAPER_QUESTIONS - elsewhere)
  );
}

/** "(a) large house" → ["a large house", "large house"] — Cambridge keys bracket optional words. */
export function expandOptionalWords(answer: string): string[] {
  const match = /\(([^()]*)\)/.exec(answer);
  if (!match) return [answer.replace(/\s+/g, " ").trim()];
  const withWord =
    answer.slice(0, match.index) +
    match[1] +
    answer.slice(match.index + match[0].length);
  const without =
    answer.slice(0, match.index) + answer.slice(match.index + match[0].length);
  return [
    ...new Set([
      ...expandOptionalWords(withWord),
      ...expandOptionalWords(without),
    ]),
  ].filter(Boolean);
}

export type ParsedKeyItem = {
  number: number;
  type: MockQuestionType;
  answers: string[];
};
export type ParsedKeySection = { title: string; items: ParsedKeyItem[] };

const TFNG = new Set(["TRUE", "FALSE", "NOT GIVEN"]);
const YNNG = new Set(["YES", "NO", "NOT GIVEN"]);

function detectType(answers: string[]): MockQuestionType {
  const upper = answers.map(a => a.toUpperCase());
  if (upper.every(a => TFNG.has(a))) return "tfng";
  if (upper.every(a => YNNG.has(a))) return "ynng";
  return "short_answer";
}

/**
 * Parse an answer key typed or pasted from a book, one answer per line:
 *   Part 2            ← optional heading starts a new section
 *   11 library        ← number, then the answer
 *   12 22 | twenty-two   ← alternatives separated by "|", " OR " or "/" (as books print)
 *   13 TRUE           ← True/False/Not Given and Yes/No/Not Given are detected
 * Without headings, numbers are split into the standard parts/passages for the module.
 */
export function parseAnswerKey(text: string, module: "listening" | "reading") {
  const errors: string[] = [];
  const headed: ParsedKeySection[] = [];
  const items: ParsedKeyItem[] = [];
  const seen = new Set<number>();

  for (const [index, raw] of text.split(/\r?\n/).entries()) {
    const line = raw.trim();
    if (!line) continue;
    // "Part 2", "Passage 3", "Section 1: Questions 1–10" …
    if (/^(part|section|passage|recording)\s*\d+\b/i.test(line)) {
      headed.push({
        title: line.replace(/\s+/g, " ").replace(/[:.\s]+$/, ""),
        items: [],
      });
      continue;
    }
    const m = /^(\d{1,3})\s*[.):\-–]?\s+(.+)$/.exec(line);
    if (!m) {
      errors.push(`Line ${index + 1}: couldn't read "${line}"`);
      continue;
    }
    const number = Number(m[1]);
    if (seen.has(number))
      errors.push(`Question ${number} appears more than once`);
    seen.add(number);
    const answers = m[2]
      .split(/\s*[|/]\s*|\s+OR\s+/i)
      .flatMap(expandOptionalWords)
      .map(a => a.trim())
      .filter(Boolean);
    const upper = answers.map(a => a.toUpperCase());
    const type = detectType(answers);
    const item = {
      number,
      type,
      answers: type === "short_answer" ? answers : upper,
    };
    if (headed.length) headed[headed.length - 1].items.push(item);
    else items.push(item);
  }

  let sections: ParsedKeySection[];
  if (headed.length) {
    sections = headed.filter(s => s.items.length);
    if (items.length) sections.unshift({ title: "Questions", items });
  } else {
    // Questions 41 and up belong to the last part.
    const parts = PAPER_LAYOUT[module].map((part, index, all) =>
      index === all.length - 1 ? { ...part, to: MAX_PAPER_QUESTIONS } : part
    );
    sections = parts
      .map(part => ({
        title: part.title,
        items: items.filter(i => i.number >= part.from && i.number <= part.to),
      }))
      .filter(s => s.items.length);
    const outside = items.filter(
      i => !parts.some(p => i.number >= p.from && i.number <= p.to)
    );
    if (outside.length)
      sections.push({ title: "Other questions", items: outside });
  }
  for (const section of sections) {
    section.items.sort((a, b) => a.number - b.number);
    // A lone "NOT GIVEN" fits both TFNG and YNNG; follow the YES/NO answers around it.
    const hasYesNo = section.items.some(i =>
      i.answers.some(a => a === "YES" || a === "NO")
    );
    if (hasYesNo)
      for (const item of section.items)
        if (item.answers.every(a => a === "NOT GIVEN")) item.type = "ynng";
  }
  return { sections, errors, count: seen.size };
}

/**
 * Official IELTS question types, for "practice by question type".
 * Nothing is tagged by hand: Reading and Listening questions belong to a type through their builder
 * question type, Writing and Speaking questions through the part they sit in. A student drilling a
 * type practises just those questions from every published test (mock_attempts.practiceType).
 */
export type PracticeTypeInfo = {
  key: string;
  label: string;
  description: string;
  /** Reading/Listening: the builder question types it covers */
  questionTypes?: MockQuestionType[];
  /** Writing/Speaking: the part it covers (0 = Task 1 / Part 1) */
  part?: number;
};

const CHOICE_TYPES: MockQuestionType[] = [
  "mcq",
  "one_choice",
  "two_choices",
  "three_choices",
  "four_choices",
  "five_choices",
];

export const PRACTICE_TYPES: Record<MockModule, PracticeTypeInfo[]> = {
  reading: [
    {
      key: "reading_matching_headings",
      label: "Matching Headings",
      description: "Choose the heading that best fits each paragraph.",
      questionTypes: ["matching_headings"],
    },
    {
      key: "reading_matching_information",
      label: "Matching Information",
      description:
        "Find which paragraph contains a given piece of information.",
      questionTypes: ["matching_information"],
    },
    {
      key: "reading_matching_features",
      label: "Matching Features",
      description: "Match statements to people, places, dates or categories.",
      questionTypes: ["matching_features", "matching"],
    },
    {
      key: "reading_sentence_endings",
      label: "Matching Sentence Endings",
      description: "Complete each sentence with the correct ending.",
      questionTypes: ["matching_sentence_endings"],
    },
    {
      key: "reading_tfng",
      label: "True / False / Not Given",
      description:
        "Decide whether statements agree with the facts in the passage.",
      questionTypes: ["tfng"],
    },
    {
      key: "reading_ynng",
      label: "Yes / No / Not Given",
      description: "Decide whether statements agree with the writer's views.",
      questionTypes: ["ynng"],
    },
    {
      key: "reading_multiple_choice",
      label: "Multiple Choice",
      description: "Choose the correct answer from several options.",
      questionTypes: CHOICE_TYPES,
    },
    {
      key: "reading_summary_completion",
      label: "Summary / Note Completion",
      description: "Fill gaps in a summary using words from the passage.",
      questionTypes: [
        "summary_completion",
        "note_completion",
        "form_completion",
      ],
    },
    {
      key: "reading_sentence_completion",
      label: "Sentence Completion",
      description: "Complete sentences with words from the passage.",
      questionTypes: ["sentence_completion"],
    },
    {
      key: "reading_diagram_labelling",
      label: "Table / Flow-chart / Diagram Completion",
      description: "Complete a table or flow-chart, or label a diagram.",
      questionTypes: [
        "table_completion",
        "flow_chart_completion",
        "diagram_labeling",
        "map_labeling",
        "plan_labeling",
        "visual_labeling",
      ],
    },
    {
      key: "reading_short_answer",
      label: "Short Answer Questions",
      description: "Answer questions using a few words from the passage.",
      questionTypes: ["short_answers", "short_answer"],
    },
  ],
  listening: [
    {
      key: "listening_form_completion",
      label: "Form / Note / Table Completion",
      description: "Fill in missing details while you listen.",
      questionTypes: ["form_completion", "note_completion", "table_completion"],
    },
    {
      key: "listening_multiple_choice",
      label: "Multiple Choice",
      description: "Choose the correct answer as the speakers talk.",
      questionTypes: [...CHOICE_TYPES, "tfng", "ynng"],
    },
    {
      key: "listening_matching",
      label: "Matching",
      description: "Match items in a list to a set of options.",
      questionTypes: [
        "matching",
        "matching_features",
        "matching_information",
        "matching_sentence_endings",
        "matching_headings",
      ],
    },
    {
      key: "listening_map_labelling",
      label: "Map / Plan / Diagram Labelling",
      description: "Label places on a map or parts of a diagram.",
      questionTypes: [
        "map_labeling",
        "plan_labeling",
        "visual_labeling",
        "diagram_labeling",
      ],
    },
    {
      key: "listening_sentence_completion",
      label: "Sentence Completion",
      description: "Complete sentences with words you hear.",
      questionTypes: ["sentence_completion"],
    },
    {
      key: "listening_flow_chart",
      label: "Flow-chart / Summary Completion",
      description: "Complete the steps of a process or a summary.",
      questionTypes: ["flow_chart_completion", "summary_completion"],
    },
    {
      key: "listening_short_answer",
      label: "Short Answer Questions",
      description: "Answer questions in a few words.",
      questionTypes: ["short_answers", "short_answer"],
    },
  ],
  writing: [
    {
      key: "writing_task1",
      label: "Task 1",
      description:
        "Describe a graph, chart, table, process or map (a letter in General Training).",
      part: 0,
    },
    {
      key: "writing_task2",
      label: "Task 2",
      description: "Write an essay giving and supporting your opinion.",
      part: 1,
    },
  ],
  speaking: [
    {
      key: "speaking_part1",
      label: "Part 1: Introduction & Interview",
      description: "Short questions about familiar topics.",
      part: 0,
    },
    {
      key: "speaking_part2",
      label: "Part 2: Cue Card",
      description: "Speak for up to 2 minutes after 1 minute of preparation.",
      part: 1,
    },
    {
      key: "speaking_part3",
      label: "Part 3: Discussion",
      description: "Discuss abstract ideas linked to the Part 2 topic.",
      part: 2,
    },
  ],
};

const PRACTICE_TYPE_INDEX = new Map(
  Object.entries(PRACTICE_TYPES).flatMap(([module, types]) =>
    types.map(
      type => [type.key, { ...type, module: module as MockModule }] as const
    )
  )
);

export function practiceTypeInfo(key: string | null | undefined) {
  return key ? (PRACTICE_TYPE_INDEX.get(key) ?? null) : null;
}

/** The practice type a question counts towards, from its question type or (Writing/Speaking) its part. */
export function practiceTypeOfQuestion(
  module: MockModule,
  type: MockQuestionType,
  partIndex: number
) {
  return (
    PRACTICE_TYPES[module].find(info =>
      info.part !== undefined
        ? info.part === partIndex
        : info.questionTypes?.includes(type)
    )?.key ?? null
  );
}

type PracticeTree = {
  module: MockModule;
  sections: { questions: { id: number; type: MockQuestionType }[] }[];
};

/** Ids of the questions in a test that belong to one practice type. */
export function practiceQuestionIds(test: PracticeTree, key: string) {
  return new Set(
    test.sections.flatMap((section, partIndex) =>
      section.questions
        .filter(
          q => practiceTypeOfQuestion(test.module, q.type, partIndex) === key
        )
        .map(q => q.id)
    )
  );
}

/** Every practice type a test has questions for. */
export function practiceTypesInTest(test: PracticeTree) {
  return Array.from(
    new Set(
      test.sections.flatMap((section, partIndex) =>
        section.questions.flatMap(
          q => practiceTypeOfQuestion(test.module, q.type, partIndex) ?? []
        )
      )
    )
  );
}

export type ContentStatus = { label: string; done: number; total: number };

/** Rich text with something in it: words or a picture, not just empty tags. */
export const hasRichText = (html: string | null | undefined) =>
  !!html &&
  (/<img\b/i.test(html) || !!html.replace(/<[^>]*>|&nbsp;/g, "").trim());

/**
 * What the admin still has to add to a module: Listening audio, Reading passages, the
 * Writing Task 1 graph or Speaking questions. null when the module needs none of these
 * (General Training Writing is a letter; answer sheets use the student's book).
 */
export function contentStatus(
  test: { module: string; variant: string; format: string },
  sections: {
    content: string | null;
    imageUrl: string | null;
    audioUrl: string | null;
    questions: { prompt: string; audioUrl?: string | null }[];
  }[]
): ContentStatus | null {
  const count = (label: string, total: number, done: boolean[]) => ({
    label,
    done: Math.min(total, done.filter(Boolean).length),
    total,
  });
  if (test.module === "listening")
    return count(
      "Audio",
      4,
      sections.map(s => !!s.audioUrl)
    );
  if (test.format === "answer_sheet") return null;
  if (test.module === "reading")
    return count(
      "Passages",
      3,
      sections.map(s => hasRichText(s.content) || !!s.imageUrl)
    );
  if (test.module === "writing") {
    if (test.variant === "general") return null;
    const task1 = sections[0];
    return count("Graph", 1, [
      !!task1?.imageUrl || /<img\b/i.test(task1?.content ?? ""),
    ]);
  }
  if (test.module === "speaking")
    return count(
      "Speaking parts",
      3,
      // Part 2's question is its cue card, written as the part's text.
      sections.map((s, index) =>
        index === 1
          ? hasRichText(s.content)
          : s.questions.some(q => q.prompt.trim() || q.audioUrl)
      )
    );
  return null;
}

/** How many question numbers these take: "choose two" is one question but two numbers. */
export function questionNumberCount(questions: { type: MockQuestionType }[]) {
  return questions.reduce(
    (total, q) => total + Math.max(1, CHOICE_SELECTION_COUNTS[q.type] ?? 1),
    0
  );
}

/** Question numbers as printed on the paper; a multi-answer question takes one number per answer. */
export function questionNumbers(
  sections: { questions: { id: number; type: MockQuestionType }[] }[]
) {
  const map = new Map<number, number>();
  let n = 0;
  for (const section of sections)
    for (const q of section.questions) {
      map.set(q.id, n + 1);
      n += Math.max(1, CHOICE_SELECTION_COUNTS[q.type] ?? 1);
    }
  return map;
}
