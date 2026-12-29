import { afterEach, describe, expect, it, vi } from "vitest";
import * as mock from "./mockDb";
import { studentRouter } from "./mockRouters";
import type { TrpcContext } from "./_core/context";

const callerFor = (role: string) =>
  studentRouter.createCaller({
    user: { id: 1, openId: "app:1", role },
  } as TrpcContext);

afterEach(() => vi.restoreAllMocks());

describe("upcoming student features", () => {
  it("sends Speaking tests to the Super Admin but not to students", async () => {
    vi.spyOn(mock, "listStudentTests").mockResolvedValue([
      { id: 1, module: "reading" },
      { id: 2, module: "speaking" },
    ] as Awaited<ReturnType<typeof mock.listStudentTests>>);

    const ids = async (role: string) =>
      (await callerFor(role).tests()).map(test => test.id);
    expect(await ids("student")).toEqual([1]);
    expect(await ids("super_admin")).toEqual([1, 2]);
  });

  it("lists resources, which also opens their files, for the Super Admin only", async () => {
    vi.spyOn(mock, "listStudentResources").mockResolvedValue([
      { resource: { id: 7, fileUrl: "/uploads/notes.pdf" }, batch: null },
    ] as Awaited<ReturnType<typeof mock.listStudentResources>>);

    expect(await callerFor("student").resources()).toEqual([]);
    expect(await callerFor("super_admin").resources()).toHaveLength(1);
  });
});
