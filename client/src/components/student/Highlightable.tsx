/**
 * Text highlighting for the test screens, like the computer-delivered IELTS: select text and choose
 * Highlight; click highlighted text to remove it. It paints with the CSS Custom Highlight API, so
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
type Mark = { start: number; end: number; text: string };
type Menu = {
  x: number;
  y: number;
  add?: Mark;
  remove?: Mark;
};

/** Styled by ::highlight(exam-highlight) in index.css. */
const NAME = "exam-highlight";
// Highlights made in a part are kept while the student moves between parts.
const memory = new Map<string, Mark[]>();

const supported = () =>
  typeof Highlight !== "undefined" && typeof CSS.highlights !== "undefined";

function registry() {
  let highlight = CSS.highlights.get(NAME);
  if (!highlight) {
    highlight = new Highlight();
    CSS.highlights.set(NAME, highlight);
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

/** Adds a mark, merging any it overlaps. */
function merge(root: Node, marks: Mark[], added: Mark): Mark[] {
  let { start, end } = added;
  const rest = marks.filter(mark => {
    if (mark.end < start || mark.start > end) return true;
    start = Math.min(start, mark.start);
    end = Math.max(end, mark.end);
    return false;
  });
  const text = (root.textContent ?? "").slice(start, end);
  return [...rest, { start, end, text }];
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
  const marksRef = useRef(marks);
  marksRef.current = marks;
  const painted = useRef<{ mark: Mark; range: Range }[]>([]);

  const paint = useCallback(() => {
    if (!root.current || !supported()) return;
    const highlight = registry();
    painted.current.forEach(({ range }) => highlight.delete(range));
    painted.current = marksRef.current.flatMap(mark => {
      const range = toRange(root.current!, mark);
      if (!range) return [];
      highlight.add(range);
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
      painted.current.forEach(({ range }) => registry().delete(range));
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
    setMenu(
      mark ? { x: event.clientX, y: event.clientY - 8, remove: mark } : null
    );
    return !!mark;
  };

  const save = (next: Mark[]) => {
    setMarks(next);
    store(storageKey, next);
    setMenu(null);
    window.getSelection()?.removeAllRanges();
  };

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
    </>
  );
}
