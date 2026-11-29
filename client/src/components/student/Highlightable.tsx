/**
 * Highlighting and notes for the test screens, like the computer-delivered IELTS: select text and
 * choose Highlight or Note; click marked text to read, change or remove it. It paints with the CSS Custom Highlight API, so
 * the page's own elements (answer boxes, drag targets) are never rewritten.
 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";

/** Character offsets in the area's text, plus the text itself to find it again if offsets move. */
type Mark = { start: number; end: number; text: string; note?: string };
type Menu = {
  x: number;
  y: number;
  add?: Mark;
  remove?: Mark;
};
/** The open note box, for the mark starting at `start`. */
type Editor = { x: number; y: number; start: number };

/** Styled by ::highlight(…) in index.css. */
const NAME = "exam-highlight";
const NOTE_NAME = "exam-note";
// Highlights made in a part are kept while the student moves between parts.
const memory = new Map<string, Mark[]>();

const supported = () =>
  typeof Highlight !== "undefined" && typeof CSS.highlights !== "undefined";

function registry(name: string) {
  let highlight = CSS.highlights.get(name);
  if (!highlight) {
    highlight = new Highlight();
    CSS.highlights.set(name, highlight);
  }
  return highlight;
}

function load(key: string | undefined): Mark[] {
  if (!key) return [];
  try {
    const saved = localStorage.getItem(key);
    if (saved) return JSON.parse(saved) as Mark[];
  } catch {
    // Storage can be unavailable (private mode).
  }
  return memory.get(key) ?? [];
}

function store(key: string | undefined, marks: Mark[]) {
  if (!key) return;
  memory.set(key, marks);
  try {
    localStorage.setItem(key, JSON.stringify(marks));
  } catch {
    // Kept in memory instead.
  }
}

function offsetOf(root: Node, node: Node, offset: number) {
  const range = document.createRange();
  range.selectNodeContents(root);
  range.setEnd(node, offset);
  return range.toString().length;
}

function toRange(root: Node, mark: Mark): Range | null {
  const full = root.textContent ?? "";
  let start = mark.start;
  if (full.slice(start, start + mark.text.length) !== mark.text) {
    // Text above changed (e.g. an option moved into an answer box): take the nearest match.
    let best = -1;
    for (
      let at = full.indexOf(mark.text);
      at !== -1;
      at = full.indexOf(mark.text, at + 1)
    )
      if (best === -1 || Math.abs(at - start) < Math.abs(best - start))
        best = at;
    if (best === -1) return null;
    start = best;
  }
  const end = start + mark.text.length;
  const range = document.createRange();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let position = 0;
  let started = false;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const length = node.textContent?.length ?? 0;
    if (!started && start < position + length) {
      range.setStart(node, start - position);
      started = true;
    }
    if (started && end <= position + length) {
      range.setEnd(node, end - position);
      return range;
    }
    position += length;
  }
  return null;
}

/** Adds a mark, merging any it overlaps (their notes are kept together). */
function merge(root: Node, marks: Mark[], added: Mark): Mark[] {
  let { start, end } = added;
  const notes: string[] = [];
  const rest = marks.filter(mark => {
    if (mark.end < start || mark.start > end) return true;
    start = Math.min(start, mark.start);
    end = Math.max(end, mark.end);
    if (mark.note) notes.push(mark.note);
    return false;
  });
  const text = (root.textContent ?? "").slice(start, end);
  const note = notes.join("\n") || undefined;
  return [...rest, { start, end, text, note }];
}

function unpaint(painted: { range: Range }[]) {
  painted.forEach(({ range }) => {
    registry(NAME).delete(range);
    registry(NOTE_NAME).delete(range);
  });
}

export default function Highlightable({
  storageKey,
  children,
}: {
  /** Unique per attempt, part and pane. Omit to keep highlights only while mounted. */
  storageKey?: string;
  children: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [marks, setMarks] = useState<Mark[]>(() => load(storageKey));
  const [menu, setMenu] = useState<Menu | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const marksRef = useRef(marks);
  marksRef.current = marks;
  const painted = useRef<{ mark: Mark; range: Range }[]>([]);

  const paint = useCallback(() => {
    if (!root.current || !supported()) return;
    unpaint(painted.current);
    painted.current = marksRef.current.flatMap(mark => {
      const range = toRange(root.current!, mark);
      if (!range) return [];
      registry(mark.note !== undefined ? NOTE_NAME : NAME).add(range);
      return [{ mark, range }];
    });
  }, []);

  useEffect(() => {
    paint();
  }, [marks, paint]);

  useEffect(() => {
    if (!root.current || !supported()) return;
    // Repaint when React replaces text (answers typed or dropped into the area).
    const observer = new MutationObserver(paint);
    observer.observe(root.current, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    return () => {
      observer.disconnect();
      unpaint(painted.current);
      painted.current = [];
    };
  }, [paint]);

  // Offer "Highlight" once a selection inside this area settles (mouse, touch or keyboard).
  useEffect(() => {
    if (!supported()) return;
    let timer: number | undefined;
    const onSelection = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const area = root.current;
        const selection = window.getSelection();
        if (!area || !selection || selection.isCollapsed) {
          setMenu(current => (current?.add ? null : current));
          return;
        }
        const range = selection.getRangeAt(0);
        const text = range.toString();
        if (!area.contains(range.commonAncestorContainer) || !text.trim()) {
          setMenu(null);
          return;
        }
        const start = offsetOf(area, range.startContainer, range.startOffset);
        const box = range.getBoundingClientRect();
        setMenu({
          x: box.left + box.width / 2,
          y: box.top,
          add: { start, end: start + text.length, text },
        });
      }, 250);
    };
    // The menu is placed in window coordinates, so drop it when the page moves.
    const hide = () => setMenu(null);
    document.addEventListener("selectionchange", onSelection);
    document.addEventListener("scroll", hide, true);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("selectionchange", onSelection);
      document.removeEventListener("scroll", hide, true);
    };
  }, []);

  const markAt = (x: number, y: number) =>
    painted.current.find(({ range }) =>
      Array.from(range.getClientRects()).some(
        box =>
          x >= box.left && x <= box.right && y >= box.top && y <= box.bottom
      )
    )?.mark;

  const openForMark = (event: MouseEvent) => {
    if (!window.getSelection()?.isCollapsed) return false;
    const mark = markAt(event.clientX, event.clientY);
    if (mark?.note !== undefined) {
      setMenu(null);
      setEditor({ x: event.clientX, y: event.clientY, start: mark.start });
      return true;
    }
    setEditor(null);
    setMenu(
      mark ? { x: event.clientX, y: event.clientY - 8, remove: mark } : null
    );
    return !!mark;
  };

  const update = (next: Mark[]) => {
    setMarks(next);
    store(storageKey, next);
  };

  const save = (next: Mark[]) => {
    update(next);
    setMenu(null);
    setEditor(null);
    window.getSelection()?.removeAllRanges();
  };

  /** Opens the note box on a selection (marking it first) or on an existing highlight. */
  const openNote = ({ x, y, add, remove }: Menu) => {
    const next = add ? merge(root.current!, marks, add) : marks;
    const target = add
      ? next[next.length - 1]
      : next.find(mark => mark === remove);
    if (!target) return;
    save(
      next.map(mark =>
        mark === target ? { ...mark, note: mark.note ?? "" } : mark
      )
    );
    setEditor({ x, y: y + 24, start: target.start });
  };
  const noted = editor && marks.find(mark => mark.start === editor.start);

  return (
    <>
      <div
        ref={root}
        onClick={openForMark}
        // Right-click works as in the real test; elsewhere the browser's own menu stays.
        onContextMenu={event => {
          if (menu?.add || openForMark(event)) event.preventDefault();
        }}
      >
        {children}
      </div>
      {menu && (
        <div
          role="toolbar"
          aria-label="Highlight"
          // Keeps the text selected while the button is pressed.
          onMouseDown={event => event.preventDefault()}
          className="fixed z-50 flex -translate-x-1/2 -translate-y-full gap-1 rounded-[4px] bg-ink p-1 text-sm text-white shadow-lg"
          style={{ left: menu.x, top: Math.max(menu.y - 6, 44) }}
        >
          {menu.add && (
            <button
              type="button"
              className="rounded-[3px] px-3 py-1.5 hover:bg-white/15"
              onClick={() => save(merge(root.current!, marks, menu.add!))}
            >
              Highlight
            </button>
          )}
          <button
            type="button"
            className="rounded-[3px] px-3 py-1.5 hover:bg-white/15"
            onClick={() => openNote(menu)}
          >
            Note
          </button>
          {menu.remove && (
            <button
              type="button"
              className="rounded-[3px] px-3 py-1.5 hover:bg-white/15"
              onClick={() => save(marks.filter(mark => mark !== menu.remove))}
            >
              Remove highlight
            </button>
          )}
          {menu.remove && marks.length > 1 && (
            <button
              type="button"
              className="rounded-[3px] px-3 py-1.5 hover:bg-white/15"
              onClick={() => save([])}
            >
              Clear all
            </button>
          )}
        </div>
      )}
      {editor && noted && (
        <div
          role="dialog"
          aria-label="Note"
          className="fixed z-50 w-72 rounded-[4px] border border-ink/30 bg-white p-3 text-sm text-ink shadow-lg"
          // Kept inside the window, near the marked text.
          style={{
            left: `clamp(8px, ${editor.x - 144}px, calc(100vw - 296px))`,
            top: `clamp(8px, ${editor.y}px, calc(100dvh - 220px))`,
          }}
        >
          <p className="mb-2 line-clamp-2 text-ink/60">“{noted.text}”</p>
          <textarea
            autoFocus
            rows={4}
            value={noted.note ?? ""}
            // Saved as it is typed, so changing part never loses it.
            onChange={event =>
              update(
                marks.map(mark =>
                  mark === noted ? { ...mark, note: event.target.value } : mark
                )
              )
            }
            placeholder="Type your note"
            aria-label="Note text"
            className="w-full resize-none rounded-[4px] border border-ink/30 p-2 outline-none focus:border-ink"
          />
          <div className="mt-2 flex justify-between">
            <button
              type="button"
              className="py-1.5 text-brand-red"
              onClick={() => save(marks.filter(mark => mark !== noted))}
            >
              Delete
            </button>
            <button
              type="button"
              className="rounded-[4px] bg-ink px-4 py-1.5 text-white"
              onClick={() =>
                // Closing an empty note leaves a plain highlight.
                save(
                  marks.map(mark =>
                    mark === noted && !mark.note?.trim()
                      ? { ...mark, note: undefined }
                      : mark
                  )
                )
              }
            >
              Close
            </button>
          </div>
        </div>
      )}
    </>
  );
}
