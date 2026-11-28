import { useEffect, useState } from "react";

/** Time left on a course offer; renders nothing without an end time or once it has passed. */
export default function HvOfferCountdown({
  endsAt,
  label,
  compact = false,
}: {
  endsAt: Date | string | null | undefined;
  label: string;
  /** One line for course cards, instead of the boxes on the course page. */
  compact?: boolean;
}) {
  // Set after mount: the server's clock would not match the browser's on hydration.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (!endsAt) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [endsAt]);

  if (!endsAt || now === null) return null;
  const seconds = Math.floor((new Date(endsAt).getTime() - now) / 1000);
  if (!(seconds > 0)) return null;

  const units = [
    ["Days", Math.floor(seconds / 86400)],
    ["Hours", Math.floor(seconds / 3600) % 24],
    ["Mins", Math.floor(seconds / 60) % 60],
    ["Secs", seconds % 60],
  ] as const;

  if (compact) {
    const [days, hours, mins, secs] = units.map(([, value]) =>
      String(value).padStart(2, "0")
    );
    return (
      <span
        role="timer"
        className="inline-flex w-fit flex-wrap items-center gap-x-1.5 rounded-full bg-brand-red/10 px-3 py-1 text-sm font-medium text-brand-red"
      >
        {label}
        <span className="tabular-nums">
          {Number(days)}d {hours}h {mins}m {secs}s
        </span>
      </span>
    );
  }

  return (
    <div className="mt-5" role="timer">
      <p className="text-sm">{label}</p>
      <div className="mt-2 grid max-w-xs grid-cols-4 gap-2">
        {units.map(([name, value]) => (
          <span
            key={name}
            className="flex flex-col items-center rounded-lg bg-white/15 py-2"
          >
            <span className="text-2xl font-semibold tabular-nums leading-none">
              {String(value).padStart(2, "0")}
            </span>
            <span className="mt-1 text-xs">{name}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
