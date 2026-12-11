// Diagnóstico temporário do WhatsApp (expira em 2026-12-13). Remover depois do teste.
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const KEY = "b89002ae391312691bec6dfe";
const WABA_ID = "2193030274903087";
const TEST_TO = "5511998937386"; // número pessoal do Marcelo
const EXPIRES_AT = Date.parse("2026-12-13T00:00:00-03:00");

async function graph(path: string, token: string, init?: RequestInit) {
  const res = await fetch(`https://graph.facebook.com/v21.0/${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  const text = await res.text();
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {
    // mantém texto
  }
  return { status: res.status, body };
}

export async function GET(request: Request) {
  if (Date.now() > EXPIRES_AT) return new NextResponse("gone", { status: 410 });
  const url = new URL(request.url);
  if (url.searchParams.get("k") !== KEY) return new NextResponse("unauthorized", { status: 401 });

  const token = process.env.WHATSAPP_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  if (!token || !phoneNumberId) {
    return NextResponse.json({ error: "WHATSAPP_TOKEN ou WHATSAPP_PHONE_NUMBER_ID ausente" }, { status: 500 });
  }

  const result: Record<string, unknown> = {};
  if (url.searchParams.get("sync") === "1") {
    result.sync_historico = await graph(`${phoneNumberId}/smb_app_data`, token, {
      method: "POST",
      body: JSON.stringify({ messaging_product: "whatsapp", sync_type: "history" }),
    });
    result.sync_contatos = await graph(`${phoneNumberId}/smb_app_data`, token, {
      method: "POST",
      body: JSON.stringify({ messaging_product: "whatsapp", sync_type: "smb_app_state_sync" }),
    });
  }
  result.inscricao = await graph(`${WABA_ID}/subscribed_apps`, token);
  if (url.searchParams.get("enviar") === "1") {
    result.envio_teste = await graph(`${phoneNumberId}/messages`, token, {
      method: "POST",
      body: JSON.stringify({
        messaging_product: "whatsapp",
        messaging_account_id: WABA_ID,
        to: TEST_TO,
        type: "text",
        text: { body: "Teste de envio do painel Prisma IA. Se chegou, o envio está funcionando." },
      }),
    });
  }
  return NextResponse.json(result);
}
