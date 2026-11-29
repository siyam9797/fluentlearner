"use client";

import { CSSProperties, ReactNode, useEffect, useRef, useState } from "react";
import { Link } from "@/lib/router";
import { cn } from "@/lib/utils";

/**
 * Watches the header's place in the page. Once it has scrolled away (not on phones), returns the
 * styles that pin it as a slim bar, lined up with the page content, and the height to hold open.
 */
function useStuckBar(enabled: boolean | undefined) {
  const slot = useRef<HTMLDivElement>(null);
  const height = useRef(0);
  const [bar, setBar] = useState<CSSProperties | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const update = () => {
      const box = slot.current?.getBoundingClientRect();
      if (!box) return;
      const desktop = window.matchMedia("(min-width: 1024px)").matches;
      // Below lg the admin has a 56px top bar; from lg a 260px sidebar.
      const top = desktop ? 0 : 56;
      const left = desktop ? 260 : 0;
      const wide = window.matchMedia("(min-width: 640px)").matches;
      setBar(
        wide && box.bottom <= top
          ? {
              top,
              left,
              paddingLeft: box.left - left,
              paddingRight: document.documentElement.clientWidth - box.right,
            }
          : null
      );
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [enabled]);

  // Measured while the header is still in the page, so pinning it never moves the content.
  useEffect(() => {
    if (!bar && slot.current) height.current = slot.current.offsetHeight;
  });

  return { slot, bar, height: bar ? height.current : undefined };
}

export default function AdminPageHeader({
  title,
  action,
  parent,
  sticky,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  parent?: { label: string; href: string };
  /** Once scrolled past, a slim bar with the breadcrumb and actions stays on screen (not on phones). */
  sticky?: boolean;
}) {
  const { slot, bar, height } = useStuckBar(sticky);
  const header = (
    <header
      className={cn(
        "flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between",
        bar
          ? "admin-compact-header fixed right-0 z-20 gap-3 border-b border-[var(--admin-border,#e6e6e6)] bg-[var(--admin-background,#f8f7ec)] py-2"
          : !sticky && "mb-10"
      )}
      style={bar ?? undefined}
    >
      <div>
        <h1
          className={cn(
            "font-display text-[34px] font-bold tracking-[-0.03em] text-[#252a30]",
            bar && "sr-only"
          )}
        >
          {title}
        </h1>
        <nav
          aria-label="Breadcrumb"
          className={cn(
            "mt-2 flex items-center gap-2 text-sm text-[#555d66]",
            bar && "mt-0"
          )}
        >
          <Link
            href="/admin"
            className="transition-colors hover:text-[#c76f42]"
          >
            Dashboard
          </Link>
          <span aria-hidden="true" className="text-[#9ba0a6]">
            ›
          </span>
          {parent && (
            <>
              <Link
                href={parent.href}
                className="transition-colors hover:text-[#c76f42]"
              >
                {parent.label}
              </Link>
              <span aria-hidden="true" className="text-[#9ba0a6]">
                ›
              </span>
            </>
          )}
          <span aria-current="page">{title}</span>
        </nav>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </header>
  );
  return sticky ? (
    <div ref={slot} className="mb-10" style={{ height }}>
      {header}
    </div>
  ) : (
    header
  );
}
