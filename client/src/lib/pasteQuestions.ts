/**
 * Turns a copied Listening part or Reading question set (plain text) into completion groups.
 * In copied text an answer field shows as its question number ending a line, with the rest
 * of the sentence on the next line.
 */
import {
  choiceSelectionCount,
  hasOptionBox,
  optionIndex,
  type MockQuestionType,
} from "@shared/mock";

export type PastedQuestion = { prompt: string; options: string[] };

/** A completion layout, or a set of questions that have their own fields. */
export type PastedGroup = {
  type: MockQuestionType;
  instruction: string;
  /** Question numbers the group takes ("Choose TWO" takes two). */
  count: number;
} & (
  | {
      /** Layout HTML with one [[0]] box per question; the real numbers are given on adding. */
      html: string;
      /** The printed word list (A, B, C…) of a summary, without its letters. */
      options?: string[];
    }
  | { questions: PastedQuestion[] }
);

export type PasteResult =
  { groups: PastedGroup[]; count: number } | { error: string };

const TASKS: [RegExp, MockQuestionType][] = [
  [/^complete the notes\b/i, "note_completion"],
  [/^complete the form\b/i, "form_completion"],
  [/^complete the table\b/i, "table_completion"],
  [/^complete the flow[- ]?chart\b/i, "flow_chart_completion"],
  [/^complete the summary\b/i, "summary_completion"],
  [/^complete the sentences\b/i, "sentence_completion"],
  [/^answer the questions\b/i, "short_answers"],
];

const RANGE = /^questions?\s+\d+(\s*(-|–|—|and|to)\s*\d+)?\s*:?$/i;
const INSTRUCTION =
  /^(write|choose|use)\b.*\b(answers?|words?|numbers?|passage|gaps?|letters?)\b/i;
const UNSUPPORTED =
  /^complete\b.*\bfrom the box\b|^choose\b.*\bfrom the box below\b.*\bgaps?\b/i;
const MATCHING =
  /^(match\b|classify\b|look at the following)|\banswers? from the box\b|\bmatch each\b|\bbox below gives a list\b|\bby choosing the correct responses?\b/im;
const SENTENCE_ENDINGS =
  /\b(correct|best) endings?\b|\blist of (phrases|endings)\b.*\bcomplete\b.*\bsentences?\b/i;
/** Lines the source page adds around the questions. */
const NOISE = /^(practice this section only|drag an option\b.*)$/i;
const WORD_LIMIT =
  /(NO MORE THAN [A-Z]+ WORDS?(?: AND\/OR A NUMBER)?|ONE OR TWO WORDS(?: AND\/OR A NUMBER)?|ONE WORD(?: AND\/OR A NUMBER| ONLY)?)/;
/** A question number ending a line, possibly followed by the dots of a printed gap. */
const BLANK = /(^|[\s(£$€])(\d{1,2})\s*[._…]*\s*$/;
const BOX = "<span data-answer-box>[[0]]</span>";

const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Drag-and-drop gaps print "Drop answer here" under the number: put the number back inline. */
function removeDropSlots(all: string[]) {
  const lines: string[] = [];
  all.forEach(line => {
    if (!/^drop answer here$/i.test(line)) {
      lines.push(line);
      return;
    }
    // A number on its own line belongs at the end of the sentence before it.
    if (!/^\d{1,2}$/.test(lines.at(-1) ?? "")) return;
    const number = lines.pop()!;
    while (lines.length && !lines.at(-1)) lines.pop();
    const before = lines.pop() ?? "";
    lines.push(before ? `${before} ${number}` : number);
  });
  return lines;
}

function parseCompletion(all: string[]): PasteResult {
  const lines = removeDropSlots(all);
  const groups: {
    type: MockQuestionType;
    instruction: string;
    count: number;
    blocks: string[];
    titled: boolean;
    words: string[];
  }[] = [];
  /** The next question number expected, so other numbers in the text stay as text. */
  let expected: number | null = null;

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    if (!line) continue;
    const task = TASKS.find(([pattern]) => pattern.test(line));
    if (!task && UNSUPPORTED.test(line)) return unsupported(line);
    if (task) {
      groups.push({
        type: task[1],
        instruction: line,
        count: 0,
        blocks: [],
        titled: false,
        words: [],
      });
      continue;
    }
    // No "Complete the…" line, only "Choose ONE OR TWO WORDS…": sentences with a gap each.
    if (!groups.length && INSTRUCTION.test(line) && WORD_LIMIT.test(line)) {
      const numbered = lines
        .slice(index + 1)
        .some(next => /^\d{1,2}[.)]?\s+.*\?$/.test(next));
      groups.push({
        type: numbered ? "short_answers" : "sentence_completion",
        instruction: line.replace(WORD_LIMIT, "**$1**"),
        count: 0,
        blocks: [],
        titled: true,
        words: [],
      });
      continue;
    }
    const group = groups.at(-1);
    if (!group)
      return {
        error: `Couldn’t tell the question type of the set starting “${line}”. Start your selection at its instruction, e.g. “Complete the notes below.”`,
      };
    // A word box without letters, a row at a time: "associations | blind | deep".
    if (!group.blocks.length && hasOptionBox(group.type)) {
      const cells = line.split("|").map(cell => cell.trim());
      // Its last row may hold a single word, which has no "|" (a title would be capitalised).
      const lastCell =
        group.words.length > 1 && /^[a-z][\w'-]*(?: [\w'-]+)?$/.test(line);
      if (cells.length > 1 || lastCell) {
        group.words.push(...cells.filter(Boolean));
        continue;
      }
    }
    // A printed word list: "A     trees<tab>B     endangered species<tab>…".
    if (!group.blocks.length && hasOptionBox(group.type)) {
      const items = line.split(/\t+/);
      const listed = items.map(
        (item, at) =>
          item.match(
            new RegExp(
              `^${String.fromCharCode(65 + group.words.length + at)}(?:\\s{2,}|\\s+)(\\S.*)$`
            )
          )?.[1]
      );
      if (listed.every(Boolean) && (items.length > 1 || group.words.length)) {
        group.words.push(...(listed as string[]).map(word => word.trim()));
        continue;
      }
    }
    if (
      !group.blocks.length &&
      (INSTRUCTION.test(line) || /^NB\b/.test(line))
    ) {
      group.instruction += `\n\n${line.replace(WORD_LIMIT, "**$1**")}`;
      continue;
    }

    // Short-answer questions start with their number and have no printed gap.
    const asked =
      group.type === "short_answers"
        ? /^(\d{1,2})[.)]?\s+(\S.*)$/.exec(line)
        : null;
    if (asked && (expected === null || Number(asked[1]) === expected)) {
      expected = Number(asked[1]) + 1;
      group.count += 1;
      group.blocks.push(`<p>${escapeHtml(asked[2]!)} ${BOX}</p>`);
      continue;
    }

    // Join the pieces a sentence was split into around its answer fields.
    let rest = line;
    let html = "";
    let boxes = 0;
    for (;;) {
      const match = BLANK.exec(rest);
      const number = match ? Number(match[2]) : null;
      if (
        !match ||
        number === null ||
        (expected !== null && number !== expected)
      )
        break;
      expected = number + 1;
      boxes += 1;
      const before = rest.slice(0, match.index + match[1].length);
      html += `${escapeHtml(before)}${BOX}`;
      const next = lines[index + 1] ?? "";
      if (
        !next ||
        TASKS.some(([pattern]) => pattern.test(next)) ||
        RANGE.test(next) ||
        // The next sentence, with its own gap: this one just ended without a full stop.
        (group.type === "sentence_completion" &&
          /^[A-Z]/.test(next) &&
          Number(BLANK.exec(next)?.[2]) === expected) ||
        // "the 26" alone on a line is the start of the next item, not the end of this sentence.
        /^(the|a|an|any|some|what|which)\s+\d{1,2}\s*[._…]*$/i.test(next) ||
        // A new line of notes starts with its label: "4000 BC: …", "17th century: …".
        /^[A-Z0-9][^:]{0,40}:(\s|$)/.test(next)
      ) {
        rest = "";
        break;
      }
      index += 1;
      rest = next;
      if (!/^[.,;:!?)%]/.test(rest)) html += " ";
    }
    html += escapeHtml(rest);
    group.count += boxes;
    // The first line without a gap is the title of the notes.
    const isTitle = !group.titled && !group.blocks.length && !boxes;
    if (isTitle) group.titled = true;
    group.blocks.push(isTitle ? `<h3>${html}</h3>` : `<p>${html}</p>`);
  }

  if (!groups.length) return { error: "No questions found in this text." };
  // "…from the box" without a box we could read would become a type-your-own-words task.
  const boxless = groups.find(
    group => UNSUPPORTED.test(group.instruction) && !group.words.length
  );
  if (boxless) return unsupported(boxless.instruction.split("\n")[0]);
  const empty = groups.find(group => !group.count);
  if (empty)
    return {
      error: `No answer gaps found under “${empty.instruction.split("\n")[0]}”`,
    };
  return {
    groups: groups.map(({ type, instruction, blocks, count, words }) => ({
      type,
      instruction,
      count,
      html: blocks.join(""),
      ...(words.length && { options: words }),
    })),
    count: groups.reduce((total, group) => total + group.count, 0),
  };
}

const unsupported = (line: string): PasteResult => ({
  error: `This question type can't be pasted yet. Found: “${line}”`,
});

/** The type of a question set that isn't a completion task, from its instructions. */
function fieldType(lines: string[]): MockQuestionType | null {
  const all = lines.join("\n");
  // "Complete the diagram below": answered by writing words next to the numbers on the image.
  const picture = /^complete the (map|plan|diagram)s?\b/im.exec(all);
  if (picture)
    return `${picture[1].toLowerCase()}_labeling` as MockQuestionType;
  // A table or graph that is a picture copies as its numbers alone: written on an image too.
  const body = lines.filter(
    line => line && !/^(complete|label|choose|write|use|NB)\b/i.test(line)
  );
  if (
    /^(complete|label)\b/im.test(all) &&
    WORD_LIMIT.test(all) &&
    body.length &&
    body.every(line => /^\d{1,2}\s*[._…]*$/.test(line))
  )
    return "diagram_labeling";
  // A completion task with a word box is not a matching set.
  if (lines.some(line => /^complete the /i.test(line))) return null;
  // Headings are numbered i, ii, iii…, which the other matching sets are not.
  if (/\b(correct|suitable) headings?\b|\blist of headings\b/i.test(all))
    return "matching_headings";
  // "Which section contains…?": the answers are the passage's paragraph letters.
  if (/\bwhich (paragraph|section) contains\b/i.test(all))
    return "matching_information";
  // "Complete each sentence with the correct ending, A-F": the endings are a lettered list.
  if (/^complete each sentence with the correct (ending|letter)/im.test(all))
    return "matching";
  // "Choose ONE phrase from the list of phrases A-J to complete each… sentence".
  if (SENTENCE_ENDINGS.test(all)) return "matching";
  // Before the choices: "Choose THREE answers from the box" is matching.
  if (MATCHING.test(all)) return "matching";
  // "Write the correct letter, A, B, C or D." is the same as "Choose the correct letter".
  // Items with a drop slot are matched from a list instead, so they are not this.
  if (
    /^write the correct letter,?\s*A,\s*B,/im.test(all) &&
    !/^drop answer here$/im.test(all)
  )
    return "one_choice";
  const choose = /^choose (two|three|four|five) (letters|answers)/im.exec(all);
  if (choose) return `${choose[1].toLowerCase()}_choices` as MockQuestionType;
  if (/^choose the correct (letter|answer)/im.test(all)) return "one_choice";
  const label = /^label the (map|plan|diagram)/im.exec(all);
  if (label) return `${label[1].toLowerCase()}_labeling` as MockQuestionType;
  // The statements may only be introduced by the key: "TRUE if the statement agrees…".
  if (/^TRUE\s+if\b/m.test(all)) return "tfng";
  if (/^YES\s+if\b/m.test(all)) return "ynng";
  if (/^do the following statements agree/im.test(all))
    return /claims|views|\bYES\b/.test(all) ? "ynng" : "tfng";
  // Items with a drop slot that take a letter ("Write the correct letter, A, B or C…").
  if (
    /^drop answer here$/im.test(all) &&
    /^write the correct letter/im.test(all)
  )
    return "matching";
  // A lettered list over a row of those letters ("A B C"): numbered statements to sort into it.
  if (
    /^A(\s+[B-Z])+$/m.test(all) &&
    /^A[.)]?\s+\S{2,}/m.test(all) &&
    /^\d{1,2}[.)]?\s+\S/m.test(all)
  )
    return "matching";
  // No instruction was copied, but numbered questions each with lettered options are choices.
  if (/^\d{1,2}\s+\S/m.test(all) && /^A$/m.test(all) && /^B$/m.test(all))
    return "one_choice";
  return null;
}

const letters = (last: string) =>
  Array.from({ length: last.charCodeAt(0) - 64 }, (_, index) =>
    String.fromCharCode(65 + index)
  );

/** Choice, True/False/Not Given and labelling sets: numbered questions, maybe with options. */
function parseMatching(all: string[]): PasteResult {
  // Drag-and-drop pages print each item as: its text, its number, an empty drop slot.
  const slotted = all.some(line => /^drop answer here$/i.test(line));
  const lines = all.filter(line => line && !/^drop answer here$/i.test(line));
  const instruction: string[] = [];
  const questions: PastedQuestion[] = [];
  /** The box of options, when the page lets it be copied. */
  const box: string[] = [];
  let expected: number | null = null;

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    if (!line) continue;
    const option = /^([A-Z])(?:[.)]\s*(.*))?$/.exec(line);
    if (option && option[1] === String.fromCharCode(65 + box.length)) {
      let value = option[2] ?? "";
      while (!value && index + 1 < lines.length) value = lines[++index];
      box.push(value);
      continue;
    }
    const start = /^(\d{1,2})(?:[.)]?\s+(.*))?$/.exec(line);
    if (start && (expected === null || Number(start[1]) === expected)) {
      expected = Number(start[1]) + 1;
      let prompt = start[2] ?? "";
      if (!prompt && slotted) {
        prompt = lines[index - 1] ?? "";
        // The first item's name was read before its number showed what it was.
        if (instruction.at(-1) === prompt) instruction.pop();
      }
      while (!prompt && index + 1 < lines.length) prompt = lines[++index];
      questions.push({ prompt: prompt.replace(/^[•·▪-]\s*/, ""), options: [] });
      continue;
    }
    if (!questions.length && !box.length) instruction.push(line);
  }

  if (!questions.length)
    return { error: "No numbered questions found in the matching set." };
  const text = instruction.join(" ");
  const range =
    /\bA\s*(?:-|–|—|to)\s*([B-Z])\b/.exec(text) ??
    /\bA,\s*B(?:,\s*[C-Z])*,?\s*or\s*([C-Z])\b/.exec(text);
  // Options that couldn't be copied are left empty, to be typed in the editor.
  const length = Math.max(
    box.length,
    range ? letters(range[1]).length : box.length || 4
  );
  const options = Array.from({ length }, (_, index) => box[index] ?? "");
  questions.forEach(question => (question.options = [...options]));
  // "Look at the following diagrams": answered beside a picture, which the editor then asks for.
  const diagrams = /\bfollowing diagrams\b/i.test(text);
  if (diagrams) {
    // The items are only numbers on the picture, so name each after its number.
    const first = expected! - questions.length;
    questions.forEach(
      (question, index) => (question.prompt ||= `Diagram ${first + index}`)
    );
  }
  return {
    groups: [
      {
        type: diagrams
          ? "diagram_labeling"
          : SENTENCE_ENDINGS.test(instruction.join(" "))
            ? "matching_sentence_endings"
            : "matching",
        // Headings of the box and of the list (no closing punctuation) are bold.
        instruction: instruction
          .map(line => (slotted && !/[?.:]$/.test(line) ? `**${line}**` : line))
          .join("\n\n"),
        questions,
        count: questions.length,
      },
    ],
    count: questions.length,
  };
}

/** The row of column letters printed over a matching grid: "i ii iii iv". */
const ROMAN_ROW = /^i(\s+[ivx]+)+$/i;

/** Matching Headings: a list numbered i, ii, iii… and the numbered paragraphs to match to it. */
function parseHeadings(all: string[]): PasteResult {
  const slotted = all.some(line => /^drop answer here$/i.test(line));
  const lines = all.filter(line => line && !/^drop answer here$/i.test(line));
  const instruction: string[] = [];
  const headings: string[] = [];
  const prompts: string[] = [];
  let expected: number | null = null;
  let columns = 0;

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    if (ROMAN_ROW.test(line)) {
      columns = line.split(/\s+/).length;
      continue;
    }
    if (/^list of headings:?$/i.test(line)) continue;
    const heading = /^([ivx]+)(?:[.)]\s*|\s+|$)(.*)$/i.exec(line);
    if (
      heading &&
      !prompts.length &&
      optionIndex("matching_headings", heading[1]) === headings.length
    ) {
      // A numeral on its own line has its heading on the next one.
      let value = heading[2];
      while (!value && index + 1 < lines.length) value = lines[++index];
      headings.push(value);
      continue;
    }
    const start = /^(\d{1,2})(?:[.)]?\s+(.*))?$/.exec(line);
    if (start && (expected === null || Number(start[1]) === expected)) {
      expected = Number(start[1]) + 1;
      let prompt = start[2] ?? "";
      // Drag-and-drop pages print the paragraph's name above its number.
      if (!prompt && slotted) {
        prompt = lines[index - 1] ?? "";
        if (instruction.at(-1) === prompt) instruction.pop();
      }
      while (!prompt && index + 1 < lines.length) prompt = lines[++index];
      prompts.push(prompt);
      continue;
    }
    if (!prompts.length && !headings.length) instruction.push(line);
  }

  if (!prompts.length)
    return { error: "No numbered questions found in the headings set." };
  // Headings that couldn't be copied are left empty, to be typed in the editor.
  const range = /\bi\s*(?:-|–|—|to)\s*([ivx]+)\b/i.exec(instruction.join(" "));
  const length =
    headings.length ||
    columns ||
    (range ? optionIndex("matching_headings", range[1]) + 1 : prompts.length);
  const options = Array.from({ length }, (_, index) => headings[index] ?? "");
  return {
    groups: [
      {
        type: "matching_headings",
        instruction: instruction.join("\n\n"),
        questions: prompts.map(prompt => ({ prompt, options: [...options] })),
        count: prompts.length,
      },
    ],
    count: prompts.length,
  };
}

/**
 * A diagram answered with words from the passage: the labels live in the picture, so the
 * text only tells how many numbered gaps there are. The questions are left empty.
 */
function parseWrittenLabeling(
  lines: string[],
  type: MockQuestionType
): PasteResult | null {
  const all = lines.join("\n");
  if (/\bA\s*(?:-|–|—|to)\s*[B-Z]\b/.test(all) || !WORD_LIMIT.test(all))
    return null;
  const instruction = lines.filter(line =>
    /^(label|complete|choose|write|use)\b/i.test(line)
  );
  // The run of numbers 1, 2, 3… (or 12, 13, 14…) printed on the image or in the answer boxes.
  const tokens = (all.match(/(?<![\w.])\d{1,2}(?![\w])/g) ?? []).map(Number);
  let last = 0;
  for (const first of new Set(tokens)) {
    let length = 0;
    for (const token of tokens) if (token === first + length) length += 1;
    if (length > last) last = length;
  }
  if (!last) return null;
  return {
    groups: [
      {
        type,
        instruction: instruction
          .map(line => line.replace(WORD_LIMIT, "**$1**"))
          .join("\n\n"),
        questions: Array.from({ length: last }, () => ({
          prompt: "",
          options: [],
        })),
        count: last,
      },
    ],
    count: last,
  };
}

function parseFields(lines: string[], type: MockQuestionType): PasteResult {
  if (type.endsWith("_labeling") && type !== "visual_labeling") {
    const written = parseWrittenLabeling(lines, type);
    if (written) return written;
  }
  const span = Math.max(1, choiceSelectionCount(type));
  const isChoice = type === "one_choice" || span > 1;
  const isInformation = type === "matching_information";
  // Questions answered with a letter from a printed row of letters.
  const isLabel = type.endsWith("_labeling") || isInformation;
  const instruction: string[] = [];
  const questions: PastedQuestion[] = [];
  let expected: number | null = null;
  /** The last other line: the stem of a "Choose TWO" question printed without a number. */
  let loose = "";
  /** Titles printed above the first choice question, e.g. "Minster Park". */
  const titles: string[] = [];
  /** Inside the worked example some papers print first: its stem and options aren't questions. */
  let inExample = false;

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    if (!line) continue;
    if (/^example$/i.test(line) && !questions.length) {
      inExample = true;
      continue;
    }
    if (inExample) {
      // The example ends at the first numbered question: a numbered line, then option A.
      const next = lines.slice(index + 1).find(Boolean) ?? "";
      if (!/^\d{1,2}\s+\S/.test(line) || !/^A(?:[.)]?\s|$)/.test(next))
        continue;
      inExample = false;
    }
    if (isInformation && !questions.length && !/^\d/.test(line)) {
      // All of its wording is instruction, apart from the row of letters.
      if (!/^[A-J](\s+[A-J])+$/.test(line)) instruction.push(line);
      continue;
    }
    if (
      /^(choose|label|write|do the following|in boxes|NB\b)|^(TRUE|FALSE|YES|NO|NOT GIVEN)\s+if\b/i.test(
        line
      ) &&
      !questions.length
    ) {
      instruction.push(line);
      continue;
    }
    const current = questions.at(-1);
    if (isChoice) {
      const next = String.fromCharCode(65 + (current?.options.length ?? 0));
      const option = new RegExp(`^([A-J])(?:[.)]?\\s+(.+))?$`).exec(line);
      if (option && (option[1] === next || option[1] === "A")) {
        // A letter on its own line has its text on the next one.
        let value = option[2] ?? "";
        while (!value && index + 1 < lines.length) value = lines[++index];
        if (option[1] === next && current) current.options.push(value);
        else if (loose) {
          questions.push({ prompt: loose, options: [value] });
          loose = "";
        }
        continue;
      }
    }
    const start = /^(\d{1,2})(?:[.)]?\s+(.*))?$/.exec(line);
    if (start && (expected === null || Number(start[1]) === expected)) {
      expected = Number(start[1]) + span;
      let prompt = start[2] ?? "";
      while (!prompt && index + 1 < lines.length) prompt = lines[++index];
      // "19 20 Which TWO…" prints both of its numbers before the question.
      for (let extra = 1; extra < span; extra++)
        prompt = prompt.replace(
          new RegExp(
            `^(?:and\\s+|[-–&,]\\s*)?${Number(start[1]) + extra}\\b\\s*`
          ),
          ""
        );
      if (isChoice && !questions.length)
        instruction.push(...titles.map(title => `**${title}**`));
      questions.push({ prompt, options: [] });
      continue;
    }
    if (!questions.length) titles.push(line);
    loose = line;
  }

  if (!questions.length)
    return { error: `No questions found under “${instruction[0] ?? type}”` };
  if (isChoice && questions.some(question => question.options.length < 2))
    return { error: "Some questions have no options. Check the copied text." };
  if (isLabel) {
    const range = /\bA\s*(?:-|–|—|to)\s*([B-Z])\b/.exec(instruction.join(" "));
    const options = letters(range?.[1] ?? "I");
    questions.forEach(question => (question.options = options));
  }
  const count = questions.length * span;
  return {
    groups: [{ type, instruction: instruction.join("\n\n"), questions, count }],
    count,
  };
}

export function parsePastedQuestions(text: string): PasteResult {
  // Each "Questions 11-14" heading starts a set, which may be a different type.
  const sets: string[][] = [[]];
  for (const raw of text.replace(/\u00a0/g, " ").split(/\r?\n/)) {
    const line = raw.trim();
    if (RANGE.test(line)) sets.push([]);
    else if (!NOISE.test(line)) sets.at(-1)!.push(line);
  }

  const groups: PastedGroup[] = [];
  for (const lines of sets) {
    if (!lines.some(Boolean)) continue;
    const type = fieldType(lines);
    const result = !type
      ? parseCompletion(lines)
      : type === "matching"
        ? parseMatching(lines)
        : type === "matching_headings"
          ? parseHeadings(lines)
          : parseFields(lines, type);
    if ("error" in result) return result;
    groups.push(...result.groups);
  }
  if (!groups.length) return { error: "No questions found in this text." };
  return {
    groups,
    count: groups.reduce((total, group) => total + group.count, 0),
  };
}

/** The wording the real paper prints in bold: "TWO", "A, B or C", "A-D". */
const EXAM_BOLD = [
  /NO MORE THAN [A-Z]+ WORDS?(?: AND\/OR A NUMBER)?/,
  /ONE OR TWO WORDS(?: AND\/OR A NUMBER)?/,
  /ONE WORD(?: AND\/OR A NUMBER| ONLY)/,
  /\b(?:ONE|TWO|THREE|FOUR|FIVE|SIX|SEVEN)\b/,
  /(?<=\bletters?,? )[A-J](?:\s*[-–—]\s*[A-J]|(?:, [A-J])*,? or [A-J])\b/,
];

function boldInstructionLine(line: string, bold: Set<string>) {
  const plain = line.replace(/\*\*/g, "");
  if (!plain) return plain;
  if (bold.has(plain)) return `**${plain}**`;
  // A line the parser already made bold (a heading) stays so.
  if (/^\*\*[^*]+\*\*$/.test(line)) return line;
  const patterns = [
    ...EXAM_BOLD.map(pattern => pattern.source),
    // Longer phrases first; single letters are left to the rules above.
    ...Array.from(bold)
      .filter(phrase => phrase.length > 2)
      .sort((a, b) => b.length - a.length)
      .map(
        phrase =>
          `(?<!\\w)${phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?!\\w)`
      ),
  ];
  return plain.replace(new RegExp(patterns.join("|"), "g"), "**$&**");
}

/**
 * Applies bold to parsed groups: the exam's own wording, plus the phrases that were bold
 * on the copied page.
 */
export function boldPastedGroups(
  groups: PastedGroup[],
  phrases: string[] = []
): PastedGroup[] {
  const bold = new Set(phrases.map(phrase => phrase.trim()).filter(Boolean));
  const escaped = new Set(Array.from(bold, escapeHtml));
  return groups.map(group => ({
    ...group,
    instruction: group.instruction
      .split("\n")
      .map(line => boldInstructionLine(line, bold))
      .join("\n"),
    // In notes, a whole line that was bold on the page (a subheading) stays bold.
    ...("html" in group && {
      html: group.html.replace(/<p>([^<]+)<\/p>/g, (block, text: string) =>
        escaped.has(text.trim()) ? `<p><strong>${text}</strong></p>` : block
      ),
    }),
  }));
}

/** A line's words alone, so a list item matches whatever its gap looked like. */
const wordsOf = (value: string) =>
  value
    .replace(/<span data-answer-box>\[\[0\]\]<\/span>/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&(amp|lt|gt);/g, "")
    .replace(/drop answer here/gi, "")
    .replace(/[^\p{L}]+/gu, "")
    .toLowerCase();

/** Turns the note lines that were list items on the copied page back into bulleted lists. */
export function listPastedGroups(
  groups: PastedGroup[],
  items: string[] = []
): PastedGroup[] {
  const listed = new Set(items.map(wordsOf).filter(Boolean));
  if (!listed.size) return groups;
  return groups.map(group =>
    "html" in group
      ? {
          ...group,
          html: group.html
            .replace(/<p>.*?<\/p>/g, block =>
              listed.has(wordsOf(block)) ? `<li>${block}</li>` : block
            )
            .replace(/(?:<li>.*?<\/li>)+/g, "<ul>$&</ul>"),
        }
      : group
  );
}
