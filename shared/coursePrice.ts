export type CoursePrices = {
  /** The special offer price; it applies only until `offerEndsAt`. */
  price: string | null;
  originalPrice: string | null;
  /** The regular discount price: it applies whenever no special offer is running. */
  regularPrice?: string | null;
  offerEndsAt?: Date | string | null;
};

/**
 * What a course costs at `now`, and the price to show struck through:
 * 1. a special offer that hasn't ended: its price, with the original struck through;
 * 2. otherwise the regular discount, with the original struck through;
 * 3. otherwise the original price alone.
 */
export function coursePriceAt(course: CoursePrices, now: number) {
  const ends = course.offerEndsAt
    ? new Date(course.offerEndsAt).getTime()
    : null;
  // A special offer runs only until its end time; with none set, there is no special offer.
  if (ends !== null && ends > now && course.price?.trim()) {
    return { price: course.price, originalPrice: course.originalPrice || null };
  }
  const original = course.originalPrice?.trim() ? course.originalPrice : null;
  if (course.regularPrice?.trim()) {
    return { price: course.regularPrice, originalPrice: original };
  }
  return { price: original || course.price || null, originalPrice: null };
}
