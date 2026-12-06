import { describe, expect, it } from "vitest";
import { coursePriceAt } from "../shared/coursePrice";

const now = Date.parse("2026-12-10T00:00:00Z");
const future = new Date("2026-12-20T00:00:00Z");
const past = new Date("2026-12-01T00:00:00Z");
const base = {
  originalPrice: "৳12,000",
  regularPrice: "৳9,500",
  price: "৳8,000",
};

describe("coursePriceAt", () => {
  it("shows the special offer while it runs", () => {
    expect(coursePriceAt({ ...base, offerEndsAt: future }, now)).toEqual({
      price: "৳8,000",
      originalPrice: "৳12,000",
    });
  });
  it("falls back to the regular discount after the special offer ends", () => {
    expect(coursePriceAt({ ...base, offerEndsAt: past }, now)).toEqual({
      price: "৳9,500",
      originalPrice: "৳12,000",
    });
  });
  it("shows the original price alone when there is no regular discount", () => {
    expect(
      coursePriceAt({ ...base, regularPrice: null, offerEndsAt: past }, now)
    ).toEqual({ price: "৳12,000", originalPrice: null });
  });
  it("shows the regular discount when no special offer is set", () => {
    expect(
      coursePriceAt({ ...base, price: null, offerEndsAt: null }, now)
    ).toEqual({
      price: "৳9,500",
      originalPrice: "৳12,000",
    });
  });
  it("needs an end time for the special offer", () => {
    expect(
      coursePriceAt({ ...base, regularPrice: null, offerEndsAt: null }, now)
    ).toEqual({
      price: "৳12,000",
      originalPrice: null,
    });
  });
  it("shows a regular discount alone when the course has no original price", () => {
    expect(
      coursePriceAt(
        { price: null, originalPrice: null, regularPrice: "৳9,500" },
        now
      )
    ).toEqual({ price: "৳9,500", originalPrice: null });
  });
});
