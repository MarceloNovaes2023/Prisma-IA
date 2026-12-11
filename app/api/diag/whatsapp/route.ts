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

  const pin = url.searchParams.get("pin");
  if (!pin) {
    const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Teste de registro</title></head><body style="font-family:sans-serif;padding:24px"><h2>Teste de registro do número</h2><p>Digite seu PIN de 6 dígitos:</p><form method="get"><input type="hidden" name="k" value="${KEY}"><input name="pin" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" style="font-size:24px;padding:12px;width:180px" autocomplete="off"><br><br><button type="submit" style="font-size:20px;padding:12px 28px">Registrar</button></form></body></html>`;
    return new NextResponse(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
  }

  const token = process.env.WHATSAPP_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  if (!token || !phoneNumberId) {
    return NextResponse.json({ error: "WHATSAPP_TOKEN ou WHATSAPP_PHONE_NUMBER_ID ausente" }, { status: 500 });
  }

  const result: Record<string, unknown> = {};
  if (/^\d{6}$/.test(pin)) {
    result.registro = await graph(`${phoneNumberId}/register`, token, {
      method: "POST",
      body: JSON.stringify({ messaging_product: "whatsapp", pin }),
    });
  } else {
    result.registro = "PIN precisa ter 6 dígitos";
  }
  result.numero = await graph(
    `${phoneNumberId}?fields=display_phone_number,status,platform_type,code_verification_status,quality_rating`,
    token,
  );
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
