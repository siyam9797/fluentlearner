const dateTime = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

/** "Just now", "5 minutes ago", "3 hours ago", then the date and time. */
export function lastActive(value: Date | string, now = Date.now()) {
  const date = new Date(value);
  const minutes = Math.floor((now - date.getTime()) / 60_000);
  const label =
    minutes < 2
      ? "Just now"
      : minutes < 60
        ? `${minutes} minutes ago`
        : minutes < 24 * 60
          ? `${Math.floor(minutes / 60)} hour${minutes < 120 ? "" : "s"} ago`
          : dateTime.format(date);
  return { label, full: dateTime.format(date) };
}
