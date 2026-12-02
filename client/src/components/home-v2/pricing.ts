import { useEffect, useState } from "react";

type Priced = {
  price: string | null;
  originalPrice: string | null;
  offerEndsAt?: Date | string | null;
};

/**
 * The price to show. While an offer runs: the offer price, with the regular price struck
 * through. After `offerEndsAt` passes: the regular price alone.
 */
export function pricingAt<T extends Priced>(course: T, now: number) {
  const ends = course.offerEndsAt
    ? new Date(course.offerEndsAt).getTime()
    : null;
  // The offer runs only until its end time; with none set, there is no offer.
  const offerRunning = ends !== null && ends > now && !!course.price;
  if (!offerRunning) {
    return { price: course.originalPrice || course.price, originalPrice: null };
  }
  return { price: course.price, originalPrice: course.originalPrice };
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
