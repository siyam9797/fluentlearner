/** The wording around payment follows whether any online gateway is on. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const gateways = vi.hoisted(() => ({
  isBkashConfigured: vi.fn(),
  isSslcommerzConfigured: vi.fn(),
}));
vi.mock("./bkash", async original => ({
  ...(await original<typeof import("./bkash")>()),
  isBkashConfigured: gateways.isBkashConfigured,
}));
vi.mock("./sslcommerz", async original => ({
  ...(await original<typeof import("./sslcommerz")>()),
  isSslcommerzConfigured: gateways.isSslcommerzConfigured,
}));
vi.mock("./db", async original => ({
  ...(await original<typeof import("./db")>()),
  getAllSiteSettings: vi.fn(async () => []),
}));

import { pageMetadata } from "../client/src/app/seo";
import { V2_FIELDS } from "../client/src/components/home-v2/content";
import {
  parseList,
  resolveValue,
} from "../client/src/components/home-v2/useV2Content";
import { ONLINE_PAYMENT_SETTING } from "../shared/const";
import { getPublicSiteSettings } from "./publicSiteSettings";

const OFF = { [ONLINE_PAYMENT_SETTING]: "false" };
const ON = { [ONLINE_PAYMENT_SETTING]: "true" };
const text = (settings: Record<string, string>, key: string) =>
  resolveValue(settings, V2_FIELDS[key]);
const items = (settings: Record<string, string>, key: string) =>
  parseList(text(settings, key), V2_FIELDS[key]);

describe("online payment switch", () => {
  beforeEach(() => {
    gateways.isBkashConfigured.mockResolvedValue(false);
    gateways.isSslcommerzConfigured.mockResolvedValue(false);
  });

  it.each([
    [false, false, "false"],
    [true, false, "true"],
    [false, true, "true"],
    [true, true, "true"],
  ])("bKash %s, SSLCommerz %s → %s", async (bkash, ssl, expected) => {
    gateways.isBkashConfigured.mockResolvedValue(bkash);
    gateways.isSslcommerzConfigured.mockResolvedValue(ssl);
    expect((await getPublicSiteSettings())[ONLINE_PAYMENT_SETTING]).toBe(
      expected
    );
  });

  it("counts as off when a gateway check fails", async () => {
    gateways.isBkashConfigured.mockRejectedValue(new Error("no database"));
    expect((await getPublicSiteSettings())[ONLINE_PAYMENT_SETTING]).toBe(
      "false"
    );
  });
});

describe("wording while online payment is off", () => {
  it("uses the offline text", () => {
    expect(text(OFF, "v2_enroll_header_description")).toBe(
      "Enroll on WhatsApp. Our team will share the payment options and confirm your seat."
    );
    expect(text(OFF, "v2_enroll_step_payment")).toBe("Confirm");
    expect(text(OFF, "v2_enroll_help_text")).toBe(
      "Questions? Message a mentor on WhatsApp."
    );
    expect(items(OFF, "v2_home_steps_items")[0].text).toBe(
      "Pick the plan that fits your goal and enroll with our team on WhatsApp."
    );
    const stage = items(OFF, "v2_process_phases")[1];
    expect(stage.text).toBe(
      "Choose a course and message us on WhatsApp. Our team will share the payment options."
    );
    expect(stage.includes.split("\n")[0]).toBe("Easy enrollment");
    const meta = pageMetadata("/enroll", OFF)!;
    expect(meta.title).toBe("Enroll in an IELTS Course | FluentLearner");
    expect(meta.description).toBe(
      "Choose your IELTS course and enroll with our team on WhatsApp."
    );
  });

  it("keeps the online text while a gateway is on", () => {
    expect(text(ON, "v2_enroll_step_payment")).toBe("Pay");
    expect(text(ON, "v2_enroll_header_description")).toMatch(/bKash/);
    expect(items(ON, "v2_home_steps_items")[0].text).toMatch(/register online/);
    expect(items(ON, "v2_process_phases")[1].includes).toMatch(
      /^Online enrollment/
    );
    expect(pageMetadata("/enroll", ON)!.title).toBe(
      "Enroll in an IELTS Course Online | FluentLearner"
    );
  });

  it("never replaces text saved by an admin", () => {
    const saved = { ...OFF, v2_enroll_help_text: "Call us." };
    expect(text(saved, "v2_enroll_help_text")).toBe("Call us.");
  });
});
