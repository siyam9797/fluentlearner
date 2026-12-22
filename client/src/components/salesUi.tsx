/** Small pieces shared by the sales CRM screens. */
import { useEffect, type ReactNode } from "react";
import { canManageAllLeads } from "@shared/roles";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";

export const salesField =
  "mt-2 min-h-11 w-full border border-[var(--admin-border)] bg-[var(--admin-card)] px-3 py-2.5 text-sm outline-none focus:border-[var(--admin-primary)]";
export const salesLabel = "text-sm font-medium text-[var(--admin-heading)]";

export const taka = (n: number | string | null | undefined) =>
  `৳${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(Number(n ?? 0))}`;

export function formatWhen(value: Date | string | null | undefined) {
  if (!value) return "—";
  return new Date(value).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

export const dateInputValue = (date: Date) => {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

export const CALL_LABEL: Record<string, string> = {
  CONNECTED: "Connected",
  NO_ANSWER: "No answer",
  BUSY: "Busy",
  SWITCHED_OFF: "Switched off",
  WRONG_NUMBER: "Wrong number",
  CALLBACK_REQUESTED: "Callback requested",
  VOICEMAIL: "Voicemail",
};
export const FOLLOW_UP_LABEL: Record<string, string> = {
  CALLBACK: "Callback",
  DEMO: "Demo class",
  MENTOR_MEETING: "Mentor meeting",
  PAYMENT_DUE: "Payment due",
  GENERAL: "General",
};
export const METHOD_LABEL: Record<string, string> = {
  CASH: "Cash",
  BKASH: "bKash",
  NAGAD: "Nagad",
  ROCKET: "Rocket",
  BANK_TRANSFER: "Bank transfer",
  CARD: "Card",
  OTHER: "Other",
};

const STATUS_TONE: Record<string, string> = {
  "New Lead": "info",
  Connected: "info",
  "Plans to Join Next Batch": "info",
  "No Answer": "warning",
  "Busy – Callback Requested": "warning",
  "Follow Up": "warning",
  "Not Interested": "inactive",
  "Wrong Lead": "failed",
  Cancelled: "failed",
};

/** Lead status as the same label the other admin lists use. Greens are the default tone. */
export function StatusPill({ status }: { status: string }) {
  return (
    <span className={`admin-status-label ${STATUS_TONE[status] ?? ""}`}>
      {status}
    </span>
  );
}

/** Keeps the "online" clock for the work-hours report ticking while the CRM is open. The pages themselves are in the sidebar menu. */
export function SalesTabs() {
  const { user } = useAuth();
  const heartbeat = trpc.sales.heartbeat.useMutation();
  useEffect(() => {
    if (!user) return;
    const beat = () => {
      if (document.visibilityState === "visible") heartbeat.mutate();
    };
    beat();
    const timer = window.setInterval(beat, 60_000);

    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);
  return null;
}

/** Admin and Super Admin see every lead; sales members only their own. */
export function useIsManager() {
  const { user } = useAuth();
  return canManageAllLeads(user?.role);
}

export function Stat({
  label,
  value,
  onClick,
}: {
  label: string;
  value: ReactNode;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className="rounded-[var(--radius-card)] bg-[var(--admin-card)] p-5 text-left disabled:cursor-default"
    >
      <p className="text-sm text-[var(--admin-body)]">{label}</p>
      <p className="mt-1.5 font-display text-2xl font-semibold tracking-tight text-[var(--admin-heading)]">
        {value}
      </p>
    </button>
  );
}

/** Titled card section, as on the admin dashboard. */
export function Panel({
  title,
  description,
  children,
  className = "",
}: {
  title: string;
  description?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`min-w-0 ${className}`}>
      <div className="mb-4">
        <h2 className="font-display text-lg font-semibold text-[var(--admin-heading)]">
          {title}
        </h2>
        {description && (
          <p className="mt-0.5 text-sm text-[var(--admin-body)]">
            {description}
          </p>
        )}
      </div>
      <div className="rounded-[var(--radius-card)] bg-[var(--admin-card)] px-5 py-2">
        {children}
      </div>
    </section>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="py-16 text-center text-[var(--admin-body)]">{children}</div>
  );
}
