import { describe, expect, it } from "vitest";
import { enrollLink, enrollMessage } from "@/lib/enrollMessage";

const sent = (link: string) => new URL(link).searchParams.get("text");

describe("enroll on WhatsApp message", () => {
  it("names the course and the student", () => {
    expect(enrollMessage("IELTS VIP", "Sample Person")).toBe(
      "Assalamu Alaikum, I want to enroll in IELTS VIP. My name is Sample Person. Please share the payment options."
    );
  });

  it("leaves out a missing name or course", () => {
    expect(enrollMessage("IELTS VIP", "   ")).toBe(
      "Assalamu Alaikum, I want to enroll in IELTS VIP. Please share the payment options."
    );
    expect(enrollMessage(null, undefined)).toBe(
      "Assalamu Alaikum, I want to enroll in a course. Please share the payment options."
    );
  });

  it("keeps Bangla names and special characters intact in the link", () => {
    for (const name of [
      "মোহাম্মদ আলী",
      "র‍্যাব ক্ষ",
      'A & B = C? #1 100% + "x" <y>',
    ]) {
      expect(sent(enrollLink("8801000000000", "Basic to IELTS ", name))).toBe(
        `Assalamu Alaikum, I want to enroll in Basic to IELTS. My name is ${name}. Please share the payment options.`
      );
    }
  });

  it("tidies line breaks and survives a broken character", () => {
    expect(
      sent(enrollLink("1", "IELTS VIP", " Sample\n\t Person\uD800 "))
    ).toBe(enrollMessage("IELTS VIP", "Sample Person"));
  });
});
