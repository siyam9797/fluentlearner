import { describe, expect, it } from "vitest";
import {
  APP_ROLES,
  canCreateUserWithRole,
  canCreateUsers,
  canManageAccountOf,
} from "@shared/roles";
import type { TrpcContext } from "./_core/context";
import { mockTestsRouter, usersRouter } from "./mockRouters";
import { appRouter } from "./routers";

const newUser = {
  name: "Test User",
  email: "new-user@example.com",
  password: "test-password-123",
};

describe("user creation permissions", () => {
  it.each(["super_admin", "admin"])("%s can create every role", creatorRole => {
    expect(canCreateUsers(creatorRole)).toBe(true);
    for (const newRole of APP_ROLES) {
      expect(canCreateUserWithRole(creatorRole, newRole)).toBe(true);
    }
  });

  it("staff can create only students and mentors", () => {
    expect(canCreateUsers("staff")).toBe(true);
    for (const newRole of APP_ROLES) {
      expect(canCreateUserWithRole("staff", newRole)).toBe(
        newRole === "student" || newRole === "mentor"
      );
    }
  });

  it.each(["marketing", "mentor", "student"])(
    "%s cannot create users",
    creatorRole => {
      expect(canCreateUsers(creatorRole)).toBe(false);
      for (const newRole of APP_ROLES) {
        expect(canCreateUserWithRole(creatorRole, newRole)).toBe(false);
      }
    }
  );

  it("rejects a staff request for another role at the API", async () => {
    const caller = usersRouter.createCaller({
      user: { role: "staff" },
    } as TrpcContext);

    await expect(
      caller.create({ ...newUser, role: "admin" })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("managing student accounts", () => {
  it("lets Staff manage students and nobody else", () => {
    expect(canManageAccountOf("staff", "student")).toBe(true);
    for (const role of ["super_admin", "admin", "marketing", "staff", "mentor"])
      expect(canManageAccountOf("staff", role)).toBe(false);
    expect(canManageAccountOf("mentor", "student")).toBe(false);
  });
});

describe("deleting attempts", () => {
  it.each(["admin", "staff", "mentor", "student"])(
    "%s cannot delete an attempt",
    async role => {
      const caller = mockTestsRouter.createCaller({
        user: { role },
      } as TrpcContext);
      await expect(caller.deleteAttempt({ id: 1 })).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
    }
  );
});

describe("deleting users", () => {
  it.each(["admin", "staff", "mentor", "student"])(
    "%s cannot delete a user",
    async role => {
      const caller = usersRouter.createCaller({
        user: { role },
      } as TrpcContext);
      await expect(caller.delete({ id: 1 })).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
    }
  );
});

describe("deleting transactions", () => {
  it.each(["admin", "staff", "mentor", "student"])(
    "%s cannot delete a transaction",
    async role => {
      const caller = appRouter.createCaller({
        user: { role },
      } as TrpcContext);
      await expect(caller.enrollments.delete({ id: 1 })).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
    }
  );
});
