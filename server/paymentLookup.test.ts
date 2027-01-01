/**
 * Payment lookups and gateway callbacks must match one exact payment ID. SQL wildcards (_ and %) in an
 * ID must never reach another person's payment.
 *
 * The database tests insert made-up rows with a random ID prefix and remove them afterwards, and every
 * wildcard keeps that prefix, so a failing test can't touch real rows.
 */
import { randomBytes, randomInt } from "node:crypto";
import { MySqlDialect } from "drizzle-orm/mysql-core";
import { inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const gateway = vi.hoisted(() => ({
  executeBkashPayment: vi.fn(),
  queryBkashPayment: vi.fn(),
  validateSslcommerzPayment: vi.fn(),
}));
vi.mock("./bkash", async original => ({
  ...(await original<typeof import("./bkash")>()),
  executeBkashPayment: gateway.executeBkashPayment,
  queryBkashPayment: gateway.queryBkashPayment,
}));
vi.mock("./sslcommerz", async original => ({
  ...(await original<typeof import("./sslcommerz")>()),
  validateSslcommerzPayment: gateway.validateSslcommerzPayment,
}));
// Nothing may leave this machine from a test.
vi.mock("./_core/notification", () => ({ notifyOwner: vi.fn() }));
vi.mock("./metaConversions", async original => ({
  ...(await original<typeof import("./metaConversions")>()),
  sendMetaPurchase: vi.fn(),
}));

import { GET as bkashCallback } from "../client/src/app/api/payments/bkash/callback/route";
import {
  GET as sslGet,
  POST as sslPost,
} from "../client/src/app/api/payments/sslcommerz/callback/route";
import type { TrpcContext } from "./_core/context";
import { appUsers, enrollments } from "./database/schema";
import { getDb } from "./db";
import * as payments from "./payments";
import { appRouter } from "./routers";

type Gateway = "bKash" | "SSLCommerz";
const SITE = "https://fluentlearner.test";

// ─────────────────────────── Without a database ───────────────────────────
describe("payment ID validation", () => {
  const bkash = "TR0011AbCdEf11700000000000";
  const ssl = "FL123Tlx2k9abc";

  it("accepts the IDs each gateway issues", () => {
    expect(payments.isValidPaymentId(bkash, "bKash")).toBe(true);
    // bKash chooses its IDs, so an underscore inside one is allowed; matching is exact.
    expect(payments.isValidPaymentId("TR0011_bCdEf1170000000", "bKash")).toBe(
      true
    );
    expect(payments.isValidPaymentId(ssl, "SSLCommerz")).toBe(true);
    expect(payments.isValidPaymentId(bkash)).toBe(true);
    expect(payments.isValidPaymentId(ssl)).toBe(true);
  });

  it.each([
    "______",
    "__________________________",
    "%",
    "%%%%%%%%%%",
    "TR0011%",
    "TR0011AbCdEf1170000000000%",
    "TR0011%25",
    "TR0011AbCdEf11700000000000\n",
    " TR0011AbCdEf11700000000000",
    "TR0011AbCdEf11700000000000)",
    "TR0011' OR '1'='1",
    "TR0011",
    "A".repeat(200),
    "",
    null,
    undefined,
  ])("rejects %j", value => {
    expect(payments.isValidPaymentId(value)).toBe(false);
    expect(payments.isValidPaymentId(value, "bKash")).toBe(false);
    expect(payments.isValidPaymentId(value, "SSLCommerz")).toBe(false);
  });

  it.each(["FL123T_x2k9abc", "FL___Tlx2k9abc", "FL123T%", bkash])(
    "rejects %j as an SSLCommerz ID, because we create those ourselves",
    value => {
      expect(payments.isValidPaymentId(value, "SSLCommerz")).toBe(false);
    }
  );
});

describe("payment query", () => {
  it.each(["bKash", "SSLCommerz"] as const)(
    "compares the whole %s ID and never uses LIKE",
    name => {
      const query = new MySqlDialect().sqlToQuery(
        payments.hasPaymentId(name, "TR0011_bCdEf1170000000")
      );
      expect(query.sql).not.toMatch(/like|regexp|instr|locate/i);
      expect(query.sql).toMatch(/ = cast\(\? as binary\)$/i);
      expect(query.params.at(-1)).toBe("TR0011_bCdEf1170000000");
    }
  );

  it("reads only a complete ID from a note", () => {
    const note = "Paid online (bKash payment TR0011ABC). [account:new:5]";
    expect(payments.readPaymentId(note, "bKash")).toBe("TR0011ABC");
    expect(payments.readPaymentId(note, "SSLCommerz")).toBeNull();
    expect(payments.readPaymentId("TR0011ABC", "bKash")).toBeNull();
    expect(payments.readPaymentId(null, "bKash")).toBeNull();
    // Two different payments in one note: not certain, so no match.
    expect(
      payments.readPaymentId("(bKash payment A) (bKash payment B)", "bKash")
    ).toBeNull();
  });
});

// ─────────────────────────── With a database ───────────────────────────
describe.skipIf(!process.env.DATABASE_URL)("payment matching", () => {
  const rows: number[] = [];
  const users: number[] = [];
  let ids: Record<Gateway, string>;
  let wild: Record<Gateway, Record<string, string>>;

  const database = async () => (await getDb())!;

  beforeEach(() => {
    const tag = randomBytes(6).toString("hex");
    const number = `9${randomInt(10_000_000, 99_999_999)}`;
    ids = { bKash: `ZZT${tag}Ab1234567`, SSLCommerz: `FL${number}Tzzabcdef` };
    wild = {
      bKash: {
        _: `ZZT${tag}Ab12345__`,
        "%": `ZZT${tag}%`,
        "other letter case": `ZZT${tag}aB1234567`,
      },
      SSLCommerz: {
        _: `FL${number}Tzzabcd__`,
        "%": `FL${number}T%`,
        "other letter case": `FL${number}TZZabcdef`,
      },
    };
    // The gateway confirms the real ID only.
    gateway.executeBkashPayment.mockImplementation(async (paymentID: string) =>
      paymentID === ids.bKash
        ? {
            paymentID,
            trxID: "TESTTRX1",
            transactionStatus: "Completed",
            amount: "8500",
          }
        : { paymentID, transactionStatus: "Initiated" }
    );
    gateway.queryBkashPayment.mockResolvedValue({
      transactionStatus: "Initiated",
    });
    gateway.validateSslcommerzPayment.mockImplementation(async () => ({
      status: "VALID",
      tran_id: ids.SSLCommerz,
      val_id: "VAL1",
      currency_type: "BDT",
      currency_amount: "8500",
      bank_tran_id: "TESTTRX1",
      card_type: "NAGAD-Nagad",
    }));
  });

  afterEach(async () => {
    const db = await database();
    if (rows.length)
      await db.delete(enrollments).where(inArray(enrollments.id, rows));
    if (users.length)
      await db.delete(appUsers).where(inArray(appUsers.id, users));
    rows.length = users.length = 0;
    vi.clearAllMocks();
  });

  async function addCheckout(name: Gateway, status: "pending" | "verified") {
    const db = await database();
    const email = `payment-test-${randomBytes(8).toString("hex")}@example.invalid`;
    const [user] = await db.insert(appUsers).values({
      name: "Payment Test Victim",
      email,
      passwordHash: "x",
      role: "student",
      isActive: status === "verified",
    });
    users.push(user.insertId);
    const [row] = await db.insert(enrollments).values({
      studentName: "Payment Test Victim",
      studentMobile: "01700000000",
      studentEmail: email,
      courseId: 987654321,
      paymentMethod: `${name} (online)`,
      paymentAccountNumber: "01700000000",
      transactionId:
        status === "verified"
          ? "TESTTRX1"
          : `${name.toLowerCase()}:${ids[name]}`,
      paymentAmount: "8500",
      status,
      adminNotes: `Online payment (${name} payment ${ids[name]}). [account:new:${user.insertId}]`,
    });
    rows.push(row.insertId);
    return { rowId: row.insertId, userId: user.insertId, email };
  }

  async function state({ rowId, userId }: { rowId: number; userId: number }) {
    const db = await database();
    const [row] = await db
      .select()
      .from(enrollments)
      .where(inArray(enrollments.id, [rowId]));
    const [user] = await db
      .select()
      .from(appUsers)
      .where(inArray(appUsers.id, [userId]));
    return {
      enrollment: row?.status ?? "deleted",
      account: user ? (user.isActive ? "active" : "inactive") : "deleted",
    };
  }

  const bkashUrl = (id: string, status: string) =>
    `${SITE}/api/payments/bkash/callback?${new URLSearchParams({ paymentID: id, status })}`;
  const sslUrl = (status: string) =>
    `${SITE}/api/payments/sslcommerz/callback?status=${status}`;
  const sslForm = (id: string, extra: Record<string, string> = {}) => ({
    method: "POST",
    body: new URLSearchParams({ tran_id: id, val_id: "VAL1", ...extra }),
  });

  const callbacks: [Gateway, string, (id: string) => Promise<Response>][] = [
    ...["success", "failure", "cancel"].map(
      status =>
        [
          "bKash",
          `GET ${status}`,
          (id: string) => bkashCallback(new Request(bkashUrl(id, status))),
        ] as [Gateway, string, (id: string) => Promise<Response>]
    ),
    ...["success", "fail", "cancel"].flatMap(
      status =>
        [
          [
            "SSLCommerz",
            `POST ${status}`,
            (id: string) => sslPost(new Request(sslUrl(status), sslForm(id))),
          ],
          [
            "SSLCommerz",
            `GET ${status}`,
            (id: string) =>
              sslGet(
                new Request(
                  `${sslUrl(status)}&${new URLSearchParams({ tran_id: id, val_id: "VAL1" })}`
                )
              ),
          ],
        ] as [Gateway, string, (id: string) => Promise<Response>][]
    ),
    [
      "SSLCommerz",
      "POST ipn",
      id =>
        sslPost(new Request(sslUrl("ipn"), sslForm(id, { status: "VALID" }))),
    ],
  ];
  const kinds = ["_", "%", "other letter case"];

  describe.each(callbacks)("%s callback, %s", (name, _step, send) => {
    it.each(kinds)("leaves another payment alone: %s", async kind => {
      const victim = await addCheckout(name, "pending");
      const response = await send(wild[name][kind]);
      expect(await state(victim)).toEqual({
        enrollment: "pending",
        account: "inactive",
      });
      expect(response.headers.get("set-cookie")).toBeNull();
      const location = response.headers.get("location");
      if (location) {
        expect(new URL(location).searchParams.get("payment")).toBe("failure");
        expect(location).not.toContain("courseId");
      }
    });
  });

  // The callbacks check the ID first; the functions behind them must be safe on their own too.
  it.each(kinds)("server functions ignore %s", async kind => {
    const bkash = await addCheckout("bKash", "pending");
    const ssl = await addCheckout("SSLCommerz", "pending");
    for (const status of ["success", "failure", "cancel"]) {
      expect(
        await payments.completeBkashPayment(wild.bKash[kind], status)
      ).toMatchObject({ ok: false, reason: "not-found" });
      expect(
        await payments.completeSslcommerzPayment(
          wild.SSLCommerz[kind],
          status,
          "VAL1"
        )
      ).toMatchObject({ ok: false, reason: "not-found" });
    }
    for (const victim of [bkash, ssl])
      expect(await state(victim)).toEqual({
        enrollment: "pending",
        account: "inactive",
      });
  });

  const caller = (email?: string, cookie?: string) =>
    appRouter.createCaller({
      user: email ? { id: 1, email, role: "student" } : null,
      req: new Request(SITE, { headers: cookie ? { cookie } : {} }),
      responseHeaders: new Headers(),
      setCookie: vi.fn(),
      clearCookie: vi.fn(),
    } as unknown as TrpcContext);

  describe.each(["bKash", "SSLCommerz"] as const)("%s result lookup", name => {
    it.each(kinds)("finds nothing for %s", async kind => {
      await addCheckout(name, "verified");
      expect(
        await caller().payments.bkashResult({ paymentID: wild[name][kind] })
      ).toBeNull();
      expect(
        await payments.onlinePaymentSummary(wild[name][kind], null)
      ).toBeNull();
    });

    it("returns only what the result page shows, for the exact ID", async () => {
      const victim = await addCheckout(name, "verified");
      const result = await caller().payments.bkashResult({
        paymentID: ids[name],
      });
      expect(Object.keys(result!).sort()).toEqual([
        "account",
        "amount",
        "course",
        "enrollmentId",
        "isOwner",
        "method",
        "password",
        "trxID",
      ]);
      expect(result).toMatchObject({
        enrollmentId: victim.rowId,
        isOwner: false,
        password: null,
        amount: "8500",
      });
      const text = JSON.stringify(result);
      expect(text).not.toContain(victim.email);
      expect(text).not.toContain("Victim");
      expect(text).not.toContain("01700000000");
    });

    it("gives the one-time password to the signed-in student only", async () => {
      const { email } = await addCheckout(name, "verified");
      const cookie = `${payments.NEW_PASSWORD_COOKIE}=k7qm-9xpt`;
      const ask = (who?: string) =>
        caller(who, cookie).payments.bkashResult({ paymentID: ids[name] });
      expect(await ask(email)).toMatchObject({
        isOwner: true,
        password: "k7qm-9xpt",
      });
      expect(await ask("someone-else@example.invalid")).toMatchObject({
        isOwner: false,
        password: null,
      });
      expect(await ask()).toMatchObject({ isOwner: false, password: null });
    });
  });

  it("still confirms a real payment with its exact ID", async () => {
    const bkash = await addCheckout("bKash", "pending");
    const ssl = await addCheckout("SSLCommerz", "pending");
    const first = await bkashCallback(
      new Request(bkashUrl(ids.bKash, "success"))
    );
    expect(first.headers.get("location")).toContain("payment=success");
    expect(first.headers.get("set-cookie")).toContain(
      payments.NEW_PASSWORD_COOKIE
    );
    const second = await sslPost(
      new Request(sslUrl("success"), sslForm(ids.SSLCommerz))
    );
    expect(second.headers.get("location")).toContain("payment=success");
    for (const row of [bkash, ssl])
      expect(await state(row)).toEqual({
        enrollment: "verified",
        account: "active",
      });
  });

  it("still removes a cancelled checkout with its exact ID", async () => {
    const row = await addCheckout("bKash", "pending");
    const response = await bkashCallback(
      new Request(bkashUrl(ids.bKash, "cancel"))
    );
    expect(response.headers.get("location")).toContain("payment=cancel");
    expect(await state(row)).toEqual({
      enrollment: "deleted",
      account: "deleted",
    });
  });
});
