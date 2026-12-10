import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { nowStamp } from "@/lib/format";
import { sendFollowupMessage } from "@/lib/whatsapp";

export const dynamic = "force-dynamic";

async function run(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const db = await getDb();
  const due = await db
    .prepare(
      `SELECT f.id, f.lead_id, f.step, f.template, l.phone, l.name, l.owner
       FROM followups f JOIN leads l ON l.id = f.lead_id
       WHERE f.status = 'pending' AND f.due_at <= datetime('now')
         AND l.stage NOT IN ('fechado','perdido','entregue','vendido','ativo','onboarding','recompra','retorno')
       ORDER BY f.due_at ASC LIMIT 40`,
    )
    .all() as { id: number; lead_id: number; step: number; template: string; phone: string; name: string; owner: string | null }[];

  let sent = 0;
  for (const row of due) {
    const result = await sendFollowupMessage(row.phone, row.template, row.name.split(" ")[0], row.owner);
    if (result.ok) sent += 1;
    await db.prepare(
      "INSERT INTO messages (lead_id, direction, body, status, template_key, provider_id, created_at) VALUES (?, 'out', ?, ?, ?, ?, ?)",
    ).run(
      row.lead_id,
      row.template,
      result.ok ? "delivered" : "failed",
      `cadência ${row.step + 1}`,
      result.providerId ?? null,
      nowStamp(),
    );
    await db.prepare("UPDATE followups SET status = 'done', sent_at = ? WHERE id = ?").run(nowStamp(), row.id);
    await db.prepare("UPDATE leads SET last_outbound_at = ? WHERE id = ?").run(nowStamp(), row.lead_id);
  }

  if (due.length > 0) {
    await db.prepare("INSERT INTO events (lead_id, type, detail, created_at) VALUES (NULL, 'cadence.run', ?, ?)").run(
      `Cron · ${sent} follow-ups enviados`,
      nowStamp(),
    );
  }

  return NextResponse.json({ due: due.length, sent, ranAt: nowStamp() });
}

export async function GET(request: Request) {
  return await run(request);
}

export async function POST(request: Request) {
  return await run(request);
}
