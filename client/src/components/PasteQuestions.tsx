"use client";

import { useState } from "react";
import { ClipboardPaste } from "lucide-react";
import {
  boldPastedGroups,
  listPastedGroups,
  parsePastedQuestions,
  type PastedGroup,
} from "@/lib/pasteQuestions";
import { withCopiedLayouts } from "@/lib/copiedLayout";
import { renderRichHtml } from "@/lib/richHtml";
import { formatInstruction } from "@/components/InstructionInput";
import { QUESTION_TYPE_LABELS } from "@shared/mock";

/** The text that is bold in the copied page's formatting. */
function boldPhrases(html: string) {
  if (!html) return [];
  const page = new DOMParser().parseFromString(html, "text/html");
  return Array.from(page.body.querySelectorAll<HTMLElement>("*"))
    .filter(
      element =>
        /^(B|STRONG|H[1-6])$/.test(element.tagName) ||
        /^(bold|[6-9]00)$/.test(element.style.fontWeight)
    )
    .map(element => (element.textContent ?? "").replace(/\s+/g, " ").trim())
    .filter(phrase => phrase && phrase.length <= 120);
}

/** The text of each list item in the copied page's formatting. */
function listItems(html: string) {
  if (!html) return [];
  const page = new DOMParser().parseFromString(html, "text/html");
  return Array.from(page.body.querySelectorAll("li")).map(
    item => item.textContent ?? ""
  );
}

/** Paste a whole copied question set, check the preview, then add it to the part. */
export default function PasteQuestions({
  remaining,
  onAdd,
}: {
  /** How many more questions this part or passage can hold. */
  remaining: number;
  onAdd: (groups: PastedGroup[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [bold, setBold] = useState<string[]>([]);
  const [items, setItems] = useState<string[]>([]);
  /** The copied page's formatting, for tables and lists. */
  const [page, setPage] = useState<HTMLElement | null>(null);
  const result = text.trim() ? parsePastedQuestions(text) : null;
  const parsed =
    result && "groups" in result
      ? {
          ...result,
          groups: withCopiedLayouts(
            listPastedGroups(boldPastedGroups(result.groups, bold), items),
            page
          ),
        }
      : null;
  const tooMany = !!parsed && parsed.count > remaining;
  const close = () => {
    setOpen(false);
    setText("");
    setBold([]);
    setItems([]);
    setPage(null);
  };

  if (!remaining) return null;
  if (!open)
    return (
      <button
        type="button"
        className="admin-button admin-button-secondary"
        onClick={() => setOpen(true)}
      >
        <ClipboardPaste className="h-4 w-4" /> Paste questions
      </button>
    );

  return (
    <div className="space-y-3 rounded-[var(--radius-card)] bg-[var(--admin-card)] p-4">
      <textarea
        autoFocus
        rows={8}
        value={text}
        onChange={event => setText(event.target.value)}
        // The box keeps plain text; the formatting is read for its bold words.
        onPaste={event => {
          const html = event.clipboardData.getData("text/html");
          setBold(boldPhrases(html));
          setItems(listItems(html));
          setPage(
            html
              ? new DOMParser().parseFromString(html, "text/html").body
              : null
          );
        }}
        aria-label="Copied questions"
        placeholder="Paste the whole part’s questions here, including their instructions."
        className="w-full rounded-[var(--radius-control)] border border-[var(--admin-border)] bg-transparent px-3 py-2.5 text-sm outline-none focus:border-[var(--admin-primary)]"
      />
      {result && "error" in result && (
        <p className="text-sm text-red-600">{result.error}</p>
      )}
      {parsed?.groups.map((group, index) => (
        <div
          key={index}
          className="space-y-2 border-t border-[var(--admin-border)] pt-3"
        >
          <p className="text-xs font-bold">
            {QUESTION_TYPE_LABELS[group.type]} · {group.count} questions
          </p>
          <div className="whitespace-pre-line text-sm">
            {formatInstruction(group.instruction)}
          </div>
          {"html" in group ? (
            <div className="rich-layout text-sm">
              {renderRichHtml(group.html, value =>
                value.replace(/\[\[0\]\]/g, "______")
              )}
            </div>
          ) : (
            <ol className="space-y-2 text-sm">
              {group.questions.map((question, number) => (
                <li key={number}>
                  <p className="font-medium">{question.prompt}</p>
                  <p className="text-[#747d87]">
                    {question.options.some(Boolean)
                      ? question.options.filter(Boolean).join(" · ")
                      : `${question.options.length} options to type after adding`}
                  </p>
                </li>
              ))}
            </ol>
          )}
        </div>
      ))}
      {tooMany && (
        <p className="text-sm text-red-600">
          This has {parsed.count} questions, but only {remaining} more fit here.
        </p>
      )}
      <div className="flex gap-3">
        <button
          type="button"
          className="admin-button admin-button-primary"
          disabled={!parsed || tooMany}
          onClick={() => {
            if (!parsed) return;
            onAdd(parsed.groups);
            close();
          }}
        >
          Add {parsed ? `${parsed.count} questions` : "questions"}
        </button>
        <button
          type="button"
          className="text-sm text-[#747d87]"
          onClick={close}
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
