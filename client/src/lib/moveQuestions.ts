/**
 * Moves a set of questions (one card of the question builder) to another Listening part or
 * Reading passage, with its completion layout and labeling image. Question numbers and the
 * [[n]] boxes still hold the old values afterwards; the editor renumbers them.
 */

import {
  FIXED_CHOICES,
  choiceSelectionCount,
  hasOptionBox,
  isCompletionType,
  type MockQuestionType,
} from "@shared/mock";
import { joinLayoutGroups, splitLayoutGroups } from "./listeningLayout";

type Question = {
  key: string;
  type: MockQuestionType;
  instruction: string;
  options: string[];
};

type Section = {
  questions: Question[];
  content: string;
  questionLayout: string;
  imageUrl: string;
  audioUrl: string;
};

export type Move = {
  from: number;
  to: number;
  /** The card's questions; empty for a completion group without answer boxes yet. */
  keys: string[];
  /** Position of the card's completion layout in the source, or null for other cards. */
  group: number | null;
};

const questionSpan = (questions: Question[]) =>
  questions.reduce(
    (total, question) =>
      total + Math.max(1, choiceSelectionCount(question.type)),
    0
  );

const usesImage = (question: Question) => question.type.endsWith("_labeling");

/** Without instructions of its own, a set would join a same-type set above it. */
function wouldMerge(previous: Question | undefined, first: Question) {
  if (previous?.type !== first.type || first.instruction.trim()) return false;
  if (isCompletionType(first.type))
    return hasOptionBox(first.type) && first.options.length > 0;
  return (
    first.type.startsWith("matching") ||
    first.type.endsWith("_labeling") ||
    !!FIXED_CHOICES[first.type] ||
    !!choiceSelectionCount(first.type)
  );
}

/** Why the card can't go there (shown in the menu), or null if it can. */
export function moveBlocker(
  sections: Section[],
  { from, to, keys }: Move,
  { limit, needsAudio }: { limit: number; needsAudio: boolean }
): string | null {
  const source = sections[from];
  const target = sections[to];
  const moving = source.questions.filter(q => keys.includes(q.key));
  // A Listening part shows its questions only once its audio is uploaded.
  if (needsAudio && !target.audioUrl) return "upload its audio first";
  if (questionSpan(target.questions) + questionSpan(moving) > limit)
    return "not enough room";
  if (
    moving.some(usesImage) &&
    target.questions.some(usesImage) &&
    target.imageUrl !== source.imageUrl
  )
    return "has its own labeling image";
  if (moving.length && wouldMerge(target.questions.at(-1), moving[0]))
    return "add instructions to this set first";
  return null;
}

/** Removes the answer boxes with these numbers (with their own line, if alone on it). */
export function removeBoxes(content: string, numbers: number[]) {
  return numbers.reduce(
    (result, number) =>
      result.replace(
        new RegExp(
          `(<p( style="[^"]*")?>)?(<span data-answer-box(="")?>)?\\[\\[${number}\\]\\](</span>)?(</p>)?`,
          "g"
        ),
        ""
      ),
    content
  );
}

/** The card goes to the end of the target part; it can be dragged into place there. */
export function moveQuestions<S extends Section>(
  sections: S[],
  { from, to, keys, group }: Move,
  /** Numbers of the moved questions that have a Matching Headings box in the passage. */
  headingNumbers: number[] = []
): S[] {
  const source = sections[from];
  const target = sections[to];
  const moving = source.questions.filter(q => keys.includes(q.key));
  const staying = source.questions.filter(q => !keys.includes(q.key));

  const sourceGroups = splitLayoutGroups(source.questionLayout);
  const movedLayout = group === null ? undefined : sourceGroups[group];
  const takesImage = moving.some(usesImage) && !!source.imageUrl;

  return sections.map((section, index) => {
    if (index === from)
      return {
        ...section,
        questions: staying,
        // Headings belong to this passage's paragraphs.
        content: removeBoxes(section.content, headingNumbers),
        questionLayout: movedLayout
          ? joinLayoutGroups(sourceGroups.filter((_, i) => i !== group))
          : section.questionLayout,
        imageUrl:
          takesImage && !staying.some(usesImage) ? "" : section.imageUrl,
      };
    if (index === to)
      return {
        ...section,
        questions: [...target.questions, ...moving],
        questionLayout: movedLayout
          ? joinLayoutGroups([
              ...splitLayoutGroups(target.questionLayout),
              movedLayout,
            ])
          : section.questionLayout,
        imageUrl: takesImage ? source.imageUrl : section.imageUrl,
      };
    return section;
  });
}
