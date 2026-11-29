"use client";

import { ReactNode } from "react";
import { Link } from "@/lib/router";
import { cn } from "@/lib/utils";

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
  /** Keeps the title and actions on screen while a long form scrolls (not on phones). */
  sticky?: boolean;
}) {
  return (
    <header
      className={cn(
        "flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between",
        sticky
          ? // Bleeds over the page padding; sits under the top bar shown below lg.
            "z-20 -mx-6 -mt-4 mb-6 border-b border-[var(--admin-border,#e6e6e6)] bg-[var(--admin-background,#f8f7ec)] px-6 py-4 sm:sticky sm:top-14 sm:-mx-10 sm:px-10 lg:top-0 lg:-mx-12 lg:px-12"
          : "mb-10"
      )}
    >
      <div>
        <h1 className="font-display text-[34px] font-bold tracking-[-0.03em] text-[#252a30]">
          {title}
        </h1>
        <nav
          aria-label="Breadcrumb"
          className="mt-2 flex items-center gap-2 text-sm text-[#555d66]"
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
}
