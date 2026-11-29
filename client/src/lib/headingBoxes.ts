/**
 * Puts Matching Headings answer boxes into a Reading passage (rich-text HTML), above the paragraph
 * each question names ("Paragraph B"), as in the computer-delivered test.
 */

/** A question that needs a box: its number and which paragraph its text names. */
export type HeadingItem = { number: number; prompt: string };

/** "Paragraph B", "Section B" or just "B" → "B". Single letters stop at J so half-typed words don't count. */
export function paragraphLetter(prompt: string): string | null {
  const text = prompt.trim();
  const named = /^(?:paragraph|section)\s+([a-z])[.):]?$/i.exec(text);
  const bare = /^([A-J])[.):]?$/.exec(text);
  return (named?.[1] ?? bare?.[1])?.toUpperCase() ?? null;
}

type Block = { at: number; text: string };

const blocks = (html: string): Block[] =>
  Array.from(
    html.matchAll(/<(p|h2|h3)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/g),
    match => ({
      at: match.index,
      text: match[2]
        .replace(/<[^>]*>/g, "")
        .replace(/&nbsp;/g, " ")
        .trim(),
    })
  );

const markedWith = (block: Block, letter: string) =>
  new RegExp(`^${letter}(?=$|[\\s.):])`).test(block.text);

/** Where the paragraph for `letter` starts, or null if the passage doesn't have it. */
function paragraphStart(html: string, letter: string): number | null {
  const all = blocks(html);
  // A passage that letters its paragraphs has a "B". Without that check, a sentence
  // starting with the word "A" would look like paragraph A.
  const second = all.find(block => markedWith(block, "B"));
  if (second) {
    const found =
      letter === "A"
        ? all.find(block => block.at < second.at && markedWith(block, "A"))
        : all.find(block => markedWith(block, letter));
    return found?.at ?? null;
  }
  // No letters in the text: paragraph A is the first full paragraph, skipping titles.
  const full = all.filter(block => block.text.length >= 80);
  return full[letter.charCodeAt(0) - 65]?.at ?? null;
}

/**
 * Adds a box on its own line above each item's paragraph. Items that already have a box, don't name
 * a paragraph, or name one the passage doesn't have are left alone.
 */
export function placeHeadingBoxes(html: string, items: HeadingItem[]) {
  let result = html;
  const placed: number[] = [];
  for (const item of items) {
    const letter = paragraphLetter(item.prompt);
    if (!letter || result.includes(`[[${item.number}]]`)) continue;
    const at = paragraphStart(result, letter);
    if (at === null) continue;
    const box = `<p><span data-answer-box="">[[${item.number}]]</span></p>`;
    result = result.slice(0, at) + box + result.slice(at);
    placed.push(item.number);
  }
  return { html: result, placed };
}
