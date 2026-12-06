import { useEffect, useState } from "react";
import { type CoursePrices, coursePriceAt } from "@shared/coursePrice";

type Priced = CoursePrices;

/**
 * The price to show. A running special offer wins; after `offerEndsAt` the regular discount
 * is shown, or the original price alone when there is none.
 */
export function pricingAt<T extends Priced>(course: T, now: number) {
  return coursePriceAt(course, now);
}

/** Re-renders the moment an offer ends, so an open page switches to the regular price. */
export function useNow(endsAt: (Date | string | null | undefined)[]) {
  const [now, setNow] = useState(() => Date.now());
  const key = endsAt
    .map(value => (value ? new Date(value).getTime() : 0))
    .join(",");
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const arm = () => {
      const current = Date.now();
      setNow(current);
      const upcoming = key
        .split(",")
        .map(Number)
        .filter(time => time > current);
      if (!upcoming.length) return;
      const delay = Math.min(
        Math.min(...upcoming) - current + 250,
        2 ** 31 - 1
      );
      timer = setTimeout(arm, delay);
    };
    arm();
    return () => clearTimeout(timer);
  }, [key]);
  return now;
}
