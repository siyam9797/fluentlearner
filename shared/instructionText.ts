/*
 * Instructions are stored one of two ways: plain text with **bold** runs (most of them), or, once
 * they use anything more (a picture, table, list…), the rich editor's HTML.
 */

/*
 * A matching or labeling set can have its own titles over the option list and over the questions
 * ("Information", "Excursions"). They travel at the end of the set's instruction.
 */
const TITLES = /<!--titles:([^>]*?)-->\s*$/;

export function splitTitles(value: string) {
  const match = TITLES.exec(value);
  if (!match) return { text: value, options: "", items: "" };
  const [options = "", items = ""] = decodeURIComponent(match[1]).split("\n");
  return { text: value.slice(0, match.index), options, items };
}

export function joinTitles(text: string, options: string, items: string) {
  if (!options && !items) return text;
  return `${text}<!--titles:${encodeURIComponent(`${options}\n${items}`)}-->`;
}

export const isRichInstruction = (value: string) =>
  /^\s*<(p|h2|h3|ul|ol|table|img)\b/i.test(value);

const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const unescapeHtml = (value: string) =>
  value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");

/** The stored instruction as editor HTML. */
export function instructionHtml(value: string) {
  if (!value || isRichInstruction(value)) return value;
  return value
    .split(/\r?\n/)
    .map(
      line =>
        `<p>${escapeHtml(line).replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")}</p>`
    )
    .join("");
}

/** Editor HTML as it is stored: plain text when paragraphs and bold are all it uses. */
export function storedInstruction(html: string) {
  if (!/^(<p>(?:[^<]|<\/?strong>|<br\s*\/?>)*<\/p>)*$/.test(html)) return html;
  const lines = Array.from(html.matchAll(/<p>([\s\S]*?)<\/p>/g), ([, line]) =>
    unescapeHtml(
      line
        .replace(/<br\s*\/?>/g, "\n")
        // Surrounding spaces stay outside the markers, so "**word **" never happens.
        .replace(
          /<strong>(\s*)([\s\S]*?)(\s*)<\/strong>/g,
          (_, before: string, inner: string, after: string) =>
            inner ? `${before}**${inner}**${after}` : before + after
        )
    )
  );
  return lines.join("\n").trimStart().replace(/\n+$/, "");
}

/** The words alone, for anything that reads an instruction as text. */
export function instructionPlainText(instruction: string) {
  const { text: value } = splitTitles(instruction);
  if (!isRichInstruction(value)) return value;
  return unescapeHtml(
    value
      .replace(/<\/(p|h2|h3|li|tr)>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
      .replace(/[ \t]+/g, " ")
  )
    .split("\n")
    .map(line => line.trim())
    .filter(Boolean)
    .join("\n");
}
