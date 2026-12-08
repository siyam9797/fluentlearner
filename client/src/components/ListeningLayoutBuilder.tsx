"use client";

import { useRef, useState, type ReactNode } from "react";
import { Plus, Trash2 } from "lucide-react";
import { nanoid } from "nanoid";
import SortableList, { DragHandle, moveTo } from "@/components/SortableList";
import AdminSelect from "@/components/AdminSelect";
import RichLayoutEditor from "@/components/RichLayoutEditor";
import InstructionInput from "@/components/InstructionInput";
import MoveToSection, {
  MoveTargetsContext,
  type MoveTargets,
} from "@/components/MoveToSection";
import {
  layoutBoxNumbers,
  splitLayoutGroups,
  type LayoutGroup,
} from "@/lib/listeningLayout";
import {
  LISTENING_QUESTION_TYPES,
  LISTENING_TYPE_INSTRUCTIONS,
  QUESTION_TYPE_LABELS,
  choiceSelectionCount,
  isCompletionType,
  type MockQuestionType,
} from "@shared/mock";

/** A question of the part or passage, in order, with its editors. */
export type BuilderQuestion = {
  key: string;
  type: MockQuestionType;
  number: number;
  instruction: string;
  /** Editor for a choice, matching or labeling question (null inside a group). */
  editor: ReactNode;
  /** Accepted-answer input for a completion box. */
  answerKey: ReactNode;
};

type Props = {
  /** The section's layout: one rich-text layout per completion group. */
  value: string;
  /** Called with every group, so the boxes can be synced with the questions. */
  onChange: (groups: LayoutGroup[]) => void;
  questions: BuilderQuestion[];
  existingQuestionCount: number;
  /** Changes a completion group (and its questions, by key) to another completion type. */
  onChangeType: (
    groups: LayoutGroup[],
    keys: string[],
    type: MockQuestionType
  ) => void;
  /** Cards dragged into a new order: the completion groups and the question keys in that order. */
  onReorder: (groups: LayoutGroup[], keys: string[]) => void;
  /** Adds choice, matching or labeling questions. */
  onCreateQuestions: (
    type: MockQuestionType,
    count: number,
    instruction: string
  ) => void;
  /** The other parts or passages a card (its question keys, completion group) can move to. */
  moveTargets: (keys: string[], group: number | null) => MoveTargets;
  labelingMedia?: ReactNode;
  /** Types the picker offers (Listening or Reading). */
  types?: readonly MockQuestionType[];
  /** Default instruction for each type. */
  typeInstructions?: Partial<Record<MockQuestionType, string>>;
  /** Most questions this part or passage may hold. */
  maxQuestions?: number;
  /** "part" or "passage", for the hints. */
  sectionWord?: string;
};

const LABELING_TYPES: MockQuestionType[] = [
  "map_labeling",
  "plan_labeling",
  "visual_labeling",
  "diagram_labeling",
];

export default function ListeningLayoutBuilder({
  value,
  onChange,
  onChangeType,
  onReorder,
  moveTargets,
  questions,
  existingQuestionCount,
  onCreateQuestions,
  labelingMedia,
  types = LISTENING_QUESTION_TYPES,
  typeInstructions = LISTENING_TYPE_INSTRUCTIONS,
  maxQuestions = 20,
  sectionWord = "part",
}: Props) {
  const [selectedType, setSelectedType] = useState<MockQuestionType | "">("");
  const [count, setCount] = useState(1);
  const [instruction, setInstruction] = useState("");
  const [typePickerOpen, setTypePickerOpen] = useState(false);
  const questionSpan = selectedType
    ? Math.max(1, choiceSelectionCount(selectedType))
    : 1;
  const remainingQuestions = Math.max(0, maxQuestions - existingQuestionCount);
  const maxGroups = Math.floor(remainingQuestions / questionSpan);
  const allowedCount = Math.min(count, maxGroups);

  const byNumber = new Map(
    questions
      .filter(question => isCompletionType(question.type))
      .map(question => [question.number, question])
  );
  const groups = splitLayoutGroups(value).map(group => {
    const members = layoutBoxNumbers(group.html).flatMap(number => {
      const question = byNumber.get(number);
      return question ? [question] : [];
    });
    // A group's instruction lives on its first question once it has one.
    return {
      ...group,
      instruction: members[0]?.instruction || group.instruction,
      members,
    };
  });
  const plainGroups = (): LayoutGroup[] =>
    groups.map(({ type, instruction, html }) => ({ type, instruction, html }));
  const updateGroup = (index: number, patch: Partial<LayoutGroup>) =>
    onChange(
      plainGroups().map((group, groupIndex) =>
        groupIndex === index ? { ...group, ...patch } : group
      )
    );

  const changeType = (index: number, type: MockQuestionType) => {
    const group = groups[index];
    const old =
      (group.type as MockQuestionType | null) ?? group.members.at(-1)?.type;
    // Swap the standard wording; instructions the admin wrote themselves stay.
    const standard =
      !group.instruction.trim() ||
      (!!old && group.instruction === typeInstructions[old]);
    onChangeType(
      plainGroups().map((item, i) =>
        i === index
          ? {
              ...item,
              type,
              instruction: standard
                ? (typeInstructions[type] ?? item.instruction)
                : item.instruction,
            }
          : item
      ),
      group.members.map(member => member.key),
      type
    );
  };

  const closePicker = () => {
    setSelectedType("");
    setTypePickerOpen(false);
  };

  // A stable id per completion group, so its editor travels with it when cards are reordered.
  const groupIds = useRef<string[]>([]);
  groups.forEach((_, index) => (groupIds.current[index] ??= nanoid()));

  // A set's card covers its first question and the ones after it without an editor of their own.
  const sets: { keys: string[]; number: number; node: ReactNode }[] = [];
  questions.forEach(question => {
    if (isCompletionType(question.type)) return;
    if (question.editor)
      sets.push({
        keys: [question.key],
        number: question.number,
        node: question.editor,
      });
    else sets.at(-1)?.keys.push(question.key);
  });

  // Groups sit in question order, before the first question numbered after them.
  const blocks = [
    ...sets.map(set => ({
      id: [...set.keys].sort()[0],
      order: set.number,
      keys: set.keys,
      group: null as number | null,
      fixed: false,
      node: set.node,
    })),
    ...groups.map((group, index) => {
      const numbers = group.members.map(member => member.number);
      const first = numbers.length ? Math.min(...numbers) : Infinity;
      const last = numbers.length ? Math.max(...numbers) : 0;
      const type =
        (group.type as MockQuestionType | null) ?? group.members.at(-1)?.type;
      return {
        id: groupIds.current[index],
        order: first - 0.5,
        keys: group.members.map(member => member.key),
        group: index as number | null,
        // A group without answer boxes has no place in the numbering yet.
        fixed: !numbers.length,
        node: (
          <div className="space-y-4 rounded-[var(--radius-card)] bg-[var(--admin-card)] p-4">
            {/* The same header as the other question cards: range, type, remove. */}
            <div className="flex flex-wrap items-center gap-2">
              <DragHandle />
              <span className="rounded bg-gray-900 px-2 py-0.5 text-xs font-bold text-white">
                {numbers.length
                  ? `Q${first}${last > first ? `–${last}` : ""}`
                  : "New group"}
              </span>
              {type && (
                <AdminSelect
                  value={type}
                  onChange={event =>
                    changeType(index, event.target.value as MockQuestionType)
                  }
                  aria-label="Question type"
                  size="sm"
                  className="w-auto min-w-[190px]"
                >
                  {types.filter(isCompletionType).map(option => (
                    <option key={option} value={option}>
                      {QUESTION_TYPE_LABELS[option]}
                    </option>
                  ))}
                </AdminSelect>
              )}
              <div className="ml-auto" />
              <MoveToSection />
              <button
                type="button"
                className="rounded p-1.5 hover:bg-red-50"
                aria-label="Remove this group"
                onClick={() => {
                  if (
                    numbers.length &&
                    !confirm("Remove this group and its questions?")
                  )
                    return;
                  groupIds.current.splice(index, 1);
                  onChange(
                    plainGroups().filter(
                      (_, groupIndex) => groupIndex !== index
                    )
                  );
                }}
              >
                <Trash2 className="h-4 w-4 text-red-500" />
              </button>
            </div>
            <div>
              <span className="mb-1 block text-sm font-medium text-gray-700">
                Instructions
              </span>
              <InstructionInput
                value={group.instruction}
                onChange={text => updateGroup(index, { instruction: text })}
              />
            </div>
            <p className="text-xs text-[#747d87]">
              Write the content like a document. Put the cursor anywhere — in a
              sentence, a list or a table cell — and use “+ Answer box” to drop
              in a numbered box. Boxes number themselves in order; delete a box
              to remove its question.
            </p>
            <RichLayoutEditor
              value={group.html}
              onChange={html => updateGroup(index, { html })}
              canCreate={remainingQuestions > 0}
              // The real number is given when the boxes are synced.
              onCreate={() => 0}
            />
            {group.members.length > 0 && (
              <div className="space-y-2">
                <p className="text-sm font-medium text-gray-700">Answers</p>
                <p className="text-xs text-[#747d87]">
                  Separate alternative answers with “|”. Matching ignores
                  capitals and surrounding punctuation.
                </p>
                {group.members.map(member => (
                  <div key={member.key} className="space-y-2">
                    {member.answerKey}
                  </div>
                ))}
              </div>
            )}
          </div>
        ),
      };
    }),
  ].sort((a, b) => a.order - b.order);

  // Each card's "Move to…" menu; a moved completion group takes its editor id with it.
  const movable = blocks.map(block => {
    const targets = moveTargets(block.keys, block.group);
    return {
      id: block.id,
      fixed: block.fixed,
      node: (
        <MoveTargetsContext.Provider
          value={{
            options: targets.options,
            move: index => {
              if (block.group !== null) groupIds.current.splice(block.group, 1);
              targets.move(index);
            },
          }}
        >
          {block.node}
        </MoveTargetsContext.Provider>
      ),
    };
  });

  const moveBlock = (from: number, to: number) => {
    const next = moveTo(blocks, from, to);
    const order = next.flatMap(block =>
      block.group === null ? [] : [block.group]
    );
    const plain = plainGroups();
    groupIds.current = order.map(index => groupIds.current[index]);
    onReorder(
      order.map(index => ({
        ...plain[index],
        // A group with questions keeps its instruction on the first one.
        instruction: groups[index].members.length
          ? ""
          : plain[index].instruction,
      })),
      next.flatMap(block => block.keys)
    );
  };

  return (
    <div className="space-y-4">
      <SortableList
        className="space-y-4"
        label="question group"
        items={movable}
        onMove={moveBlock}
      />

      {typePickerOpen && (
        <div className="flex items-center gap-3">
          <AdminSelect
            aria-label="Question type"
            className="min-w-0 flex-1"
            value={selectedType}
            onChange={event => {
              const nextType = event.target.value as MockQuestionType | "";
              const nextInstruction = nextType
                ? (typeInstructions[nextType] ?? "")
                : "";
              // A completion type starts its own layout; its boxes are added there.
              if (nextType && isCompletionType(nextType)) {
                onChange([
                  ...plainGroups(),
                  { type: nextType, instruction: nextInstruction, html: "" },
                ]);
                closePicker();
                return;
              }
              setSelectedType(nextType);
              setCount(1);
              setInstruction(nextInstruction);
            }}
          >
            <option value="">Select a question type…</option>
            {types.map(type => (
              <option key={type} value={type}>
                {QUESTION_TYPE_LABELS[type]}
              </option>
            ))}
          </AdminSelect>
          <button
            type="button"
            className="shrink-0 text-xs font-medium text-[#747d87] hover:text-[#30363d]"
            onClick={closePicker}
          >
            Cancel
          </button>
        </div>
      )}

      {selectedType && (
        <div className="space-y-4 rounded-[var(--radius-card)] bg-[var(--admin-card)] p-4 sm:p-5">
          <div>
            <span className="mb-1.5 block text-xs font-medium text-[#30363d]">
              Instructions for this group
            </span>
            <InstructionInput value={instruction} onChange={setInstruction} />
          </div>
          <div className="grid gap-3 sm:grid-cols-[minmax(0,220px)_auto] sm:items-end">
            <label>
              <span className="mb-1.5 block text-xs font-medium text-[#30363d]">
                How many? · {remainingQuestions} of {maxQuestions} remaining
              </span>
              <AdminSelect
                value={allowedCount}
                onChange={event => setCount(Number(event.target.value))}
                disabled={!maxGroups}
              >
                {!maxGroups && (
                  <option value={0}>
                    {sectionWord === "passage"
                      ? "Passage is full"
                      : "Part is full"}
                  </option>
                )}
                {Array.from({ length: maxGroups }, (_, index) => index + 1).map(
                  amount => (
                    <option key={amount} value={amount}>
                      {amount}
                    </option>
                  )
                )}
              </AdminSelect>
            </label>
            <button
              type="button"
              className="admin-button admin-button-secondary sm:justify-self-start"
              disabled={!allowedCount}
              onClick={() => {
                onCreateQuestions(selectedType, allowedCount, instruction);
                closePicker();
              }}
            >
              <Plus className="h-4 w-4" /> Add {allowedCount}{" "}
              {allowedCount === 1 ? "question" : "questions"}
            </button>
          </div>
        </div>
      )}

      {selectedType && LABELING_TYPES.includes(selectedType) && labelingMedia}

      {!typePickerOpen &&
        (remainingQuestions > 0 ? (
          <button
            type="button"
            className="flex w-full items-center justify-center gap-2 rounded-[var(--radius-card)] border border-dashed border-[var(--admin-border)] px-5 py-8 text-sm font-medium text-[#30363d] transition-colors hover:border-[#c76f42] hover:text-[#c76f42]"
            onClick={() => {
              setSelectedType("");
              setInstruction("");
              setCount(1);
              setTypePickerOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            {existingQuestionCount ? "Add more questions" : "Add question"}
            <span className="font-normal text-[#747d87]">
              · {remainingQuestions} of {maxQuestions} remaining
            </span>
          </button>
        ) : (
          <p className="rounded-[var(--radius-card)] bg-[var(--admin-card)] px-5 py-4 text-center text-sm text-[#747d87]">
            {`All ${maxQuestions} questions for this ${sectionWord} have been added.`}
          </p>
        ))}
    </div>
  );
}
