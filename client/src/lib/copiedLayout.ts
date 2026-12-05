/**
 * Builds completion layouts from the copied page's formatting, which keeps what plain text
 * loses: tables, lists and which line each gap belongs to.
 */
import type { PastedGroup } from "./pasteQuestions";

const BOX = "<span data-answer-box>[[0]]</span>";
const TASK = /^(complete the |answer the questions)/i;
const INSTRUCTION =
  /^(write|choose|use)\b.*\b(answers?|words?|numbers?|passage|gaps?|letters?)\b/i;
const TAGS: Record<string, string> = {
  p: "p",
  ul: "ul",
  ol: "ol",
  li: "li",
  table: "table",
  thead: "thead",
  tbody: "tbody",
  tr: "tr",
  th: "th",
  td: "td",
  strong: "strong",
  b: "strong",
  em: "em",
  i: "em",
  u: "u",
  h1: "h3",
  h2: "h3",
  h3: "h3",
  h4: "h3",
};
/** Tags whose own whitespace is only the page's indentation. */
const CONTAINERS = new Set(["ul", "ol", "table", "thead", "tbody", "tr"]);

const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const textOf = (node: Node) =>
  (node.textContent ?? "").replace(/\s+/g, " ").trim();
const isElement = (node: Node): node is Element => node.nodeType === 1;

/** An answer field, or the wrapper holding a gap's number and field (or drop slot). */
function isGap(element: Element) {
  const tag = element.tagName.toLowerCase();
  if (tag === "input")
    return !/^(radio|checkbox|hidden)$/i.test(
      element.getAttribute("type") ?? ""
    );
  return (
    /question-item\b/.test(element.getAttribute("class") ?? "") &&
    !element.querySelector("input[type=radio], input[type=checkbox]") &&
    (!!element.querySelector("input") ||
      /drop answer here/i.test(textOf(element)))
  );
}

function serialize(node: Node): string {
  if (node.nodeType === 3)
    return escapeHtml((node.textContent ?? "").replace(/\s+/g, " "));
  if (!isElement(node)) return "";
  if (isGap(node)) return BOX;
  const name = node.tagName.toLowerCase();
  if (name === "br") return "<br>";
  const children = Array.from(node.childNodes)
    .filter(
      child => !(CONTAINERS.has(name) && child.nodeType === 3 && !textOf(child))
    )
    .map(serialize)
    .join("");
  const tag = TAGS[name];
  if (!tag) return children;
  if (tag === "td" || tag === "th") {
    const span = ["colspan", "rowspan"]
      .map(key => {
        const value = Number(node.getAttribute(key));
        return value > 1 ? ` ${key}="${value}"` : "";
      })
      .join("");
    return `<${tag}${span}>${blocks(children)}</${tag}>`;
  }
  if (tag === "li") return `<li>${blocks(children)}</li>`;
  if (tag === "p" && !children.trim()) return "";
  return `<${tag}>${children}</${tag}>`;
}

/** A cell or list item holds paragraphs: loose text gets one. */
const blocks = (html: string) =>
  /^<(p|ul|ol|h3|table)\b/.test(html.trim())
    ? html.trim()
    : `<p>${html.trim()}</p>`;

/**
 * Replaces each completion group's layout with the one on the copied page, when the two
 * agree on the number of gaps; otherwise the plain-text layout stays.
 */
export function withCopiedLayouts(
  groups: PastedGroup[],
  page: ParentNode | null
): PastedGroup[] {
  if (!page) return groups;
  const tasks = Array.from(page.querySelectorAll("p")).filter(p =>
    TASK.test(textOf(p))
  );
  let next = 0;
  return groups.map(group => {
    if (!("html" in group)) return group;
    const task = tasks[next++];
    if (!task) return group;
    const content: Node[] = [];
    for (let node = task.nextSibling; node; node = node.nextSibling) {
      if (tasks.includes(node as HTMLParagraphElement)) break;
      if (!content.length && (!textOf(node) || INSTRUCTION.test(textOf(node))))
        continue;
      content.push(node);
    }
    const html = content.map(serialize).join("").trim();
    return html.split(BOX).length - 1 === group.count
      ? { ...group, html }
      : group;
  });
}
