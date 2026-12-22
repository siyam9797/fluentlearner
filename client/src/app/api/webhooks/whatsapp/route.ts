/**
 * Meta WhatsApp Cloud API webhook for the sales CRM.
 *  GET  : Meta's subscription check (echoes the challenge when the verify token matches)
 *  POST : delivery receipts and inbound messages (signature checked when an app secret is set)
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { ENV } from "@server/_core/env";
import { processWebhook } from "@server/salesWhatsapp";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const expected = ENV.whatsapp.webhookVerifyToken;
  if (
    url.searchParams.get("hub.mode") === "subscribe" &&
    expected &&
    url.searchParams.get("hub.verify_token") === expected
  )
    return new Response(url.searchParams.get("hub.challenge") ?? "", {
      status: 200,
      headers: { "Content-Type": "text/plain" },
    });
  return Response.json({ error: "Invalid verify token" }, { status: 403 });
}

export async function POST(request: Request) {
  // The signature covers the exact bytes Meta sent, so read the raw body first.
  const raw = await request.text();
  const secret = ENV.whatsapp.webhookAppSecret.trim();
  if (secret) {
    const given = Buffer.from(request.headers.get("x-hub-signature-256") ?? "");
    const want = Buffer.from(`sha256=${createHmac("sha256", secret).update(raw).digest("hex")}`);
    if (given.length !== want.length || !timingSafeEqual(given, want))
      return Response.json({ error: "Invalid signature" }, { status: 401 });
  }
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const result = await processWebhook(payload);
  return Response.json({ ok: true, ...result });
}
