import { NextResponse } from "next/server";
import { maybeAutoReply } from "@/lib/ai";
import { getDb } from "@/lib/db";
import { nowStamp } from "@/lib/format";
import { handleInbound } from "@/lib/ingest";
import {
  parseYCloudInbound,
  parseYCloudStatusUpdate,
  verifyYCloudSignature,
  ycloudConfig,
} from "@/lib/ycloud";

export const dynamic = "force-dynamic";

// Health check sem expor nenhum segredo.
export async function GET() {
  return NextResponse.json({
    ok: true,
    service: "ycloud-webhook",
    configured: Boolean(ycloudConfig().webhookSecret),
  });
}

async function recordEvent(eventType: string, eventId: string | null, rawBody: string) {
  try {
    const db = await getDb();
    await db
      .prepare(
        "CREATE TABLE IF NOT EXISTS webhook_events (id TEXT PRIMARY KEY, provider TEXT NOT NULL, event_type TEXT NOT NULL, payload TEXT NOT NULL, received_at TEXT NOT NULL)",
      )
      .run();
    await db
      .prepare(
        "INSERT OR IGNORE INTO webhook_events (id, provider, event_type, payload, received_at) VALUES (?, 'ycloud', ?, ?, ?)",
      )
      .bind(eventId ?? crypto.randomUUID(), eventType, rawBody, nowStamp())
      .run();
  } catch {
    // Registro de auditoria nunca deve derrubar o webhook.
  }
}

export async function POST(request: Request) {
  const rawBody = await request.text();
  const valid = await verifyYCloudSignature(
    rawBody,
    request.headers.get("ycloud-signature"),
  );
  if (!valid) {
    return NextResponse.json({ error: "assinatura inválida" }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }

  const eventType =
    typeof (payload as { type?: unknown })?.type === "string"
      ? ((payload as { type: string }).type as string)
      : "unknown";
  const eventId =
    typeof (payload as { id?: unknown })?.id === "string"
      ? ((payload as { id: string }).id as string)
      : null;
  await recordEvent(eventType, eventId, rawBody);

  const inbound = parseYCloudInbound(payload);
  if (inbound) {
    if (!inbound.text) {
      return NextResponse.json({ ok: true, event: eventType, ignored: "sem texto" });
    }
    const url = new URL(request.url);
    const result = await handleInbound({
      from: inbound.from,
      name: inbound.name,
      text: inbound.text,
      providerId: inbound.providerId,
      vertical: url.searchParams.get("vertical") ?? undefined,
    });
    const ai = await maybeAutoReply(result.leadId);
    return NextResponse.json({
      ok: true,
      event: eventType,
      leadId: result.leadId,
      created: result.created,
      replied: ai.replied,
    });
  }

  const update = parseYCloudStatusUpdate(payload);
  if (update && (update.providerId || update.wamid)) {
    const db = await getDb();
    await db
      .prepare("UPDATE messages SET status = ? WHERE provider_id = ? OR provider_id = ?")
      .bind(update.status, update.providerId ?? "", update.wamid ?? "")
      .run();
    return NextResponse.json({ ok: true, event: eventType, status: update.status });
  }

  return NextResponse.json({ ok: true, event: eventType, ignored: true });
}
