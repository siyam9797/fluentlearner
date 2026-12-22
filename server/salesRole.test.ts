import { describe, expect, it } from "vitest";
import {
  APP_ROLES,
  canAccessAdminDashboard,
  canAccessAdminPortal,
  canAccessSales,
  canManageAllLeads,
  creatableRoles,
} from "@shared/roles";
import { USER_ROLES } from "./database/schema";
import { adminProcedure, router, salesProcedure } from "./_core/trpc";
import type { TrpcContext } from "./_core/context";
import { normalizePhone, normalizeWhatsAppE164Phone } from "./salesPhone";

const accessRouter = router({
  sales: salesProcedure.query(() => "allowed"),
  admin: adminProcedure.query(() => "allowed"),
});

const callerFor = (role: string, openId = "app:7") =>
  accessRouter.createCaller({ user: { role, openId } } as TrpcContext);

describe("Sales role", () => {
  it("is assignable and stored by both user tables", () => {
    expect(APP_ROLES).toContain("sales");
    expect(USER_ROLES).toContain("sales");
  });

  it("enters the portal and the CRM, but not the general admin API", async () => {
    expect(canAccessAdminPortal("sales")).toBe(true);
    expect(canAccessAdminDashboard("sales")).toBe(false);
    expect(canAccessSales("sales")).toBe(true);
    expect(canManageAllLeads("sales")).toBe(false);
    await expect(callerFor("sales").sales()).resolves.toBe("allowed");
    await expect(callerFor("sales").admin()).rejects.toThrow();
  });

  it("gives Admin and Super Admin every lead; nobody else gets the CRM", async () => {
    for (const role of ["admin", "super_admin"]) {
      expect(canManageAllLeads(role)).toBe(true);
      await expect(callerFor(role).sales()).resolves.toBe("allowed");
    }
    for (const role of ["staff", "mentor", "marketing", "student"]) {
      expect(canAccessSales(role)).toBe(false);
      await expect(callerFor(role).sales()).rejects.toThrow();
    }
  });

  it("is created by Admin only", () => {
    expect(creatableRoles("admin")).toContain("sales");
    expect(creatableRoles("staff")).not.toContain("sales");
  });
});

describe("normalizePhone", () => {
  it("stores every Bangladesh format the way the old CRM did, so imports match", () => {
    for (const raw of ["01712345678", "+880 1712-345678", "8801712345678", "01712 345 678", "1712345678"])
      expect(normalizePhone(raw)).toBe("01712345678");
  });

  it("keeps other countries as +digits and rejects numbers that cannot be real", () => {
    expect(normalizePhone("+44 7911 123456")).toBe("+447911123456");
    expect(normalizePhone("123")).toBeNull();
    expect(normalizePhone("abc")).toBeNull();
    expect(normalizePhone("1.7E+9")).toBeNull();
    expect(normalizePhone("8801")).toBeNull();
  });

  it("gives WhatsApp the international form", () => {
    expect(normalizeWhatsAppE164Phone("01712345678")).toMatchObject({ valid: true, e164: "+8801712345678", waId: "8801712345678" });
    expect(normalizeWhatsAppE164Phone("017123")).toMatchObject({ valid: false });
  });
});
