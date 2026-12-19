// Integração YCloud (WhatsApp Business Platform).
// Segredos vêm apenas de variáveis de ambiente do Worker:
// YCLOUD_API_KEY, YCLOUD_FROM, YCLOUD_WABA_ID, YCLOUD_WEBHOOK_SECRET.

export type YCloudSendResult = {
  ok: boolean;
  providerId?: string;
  error?: string;
};

export type YCloudInbound = {
  from: string;
  name?: string;
  text: string;
  providerId?: string;
  type: string;
};

export type YCloudStatusUpdate = {
  providerId?: string;
  wamid?: string;
  status: string;
};

const YCLOUD_API_BASE = "https://api.ycloud.com/v2";

export function ycloudConfig() {
  return {
    apiKey: process.env.YCLOUD_API_KEY?.trim() ?? "",
    from: process.env.YCLOUD_FROM?.trim() ?? "",
    wabaId: process.env.YCLOUD_WABA_ID?.trim() ?? "",
    webhookSecret: process.env.YCLOUD_WEBHOOK_SECRET?.trim() ?? "",
  };
}

export function isYCloudConfigured(): boolean {
  const cfg = ycloudConfig();
  return Boolean(cfg.apiKey && cfg.from);
}

export function normalizeYCloudPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return digits ? `+${digits}` : "";
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// Header YCloud-Signature: t=<unix>,s=<hmac-sha256 hex de "<t>.<rawBody>">
export async function verifyYCloudSignature(
  rawBody: string,
  signatureHeader: string | null,
  secret: string = ycloudConfig().webhookSecret,
  nowSeconds: number = Math.floor(Date.now() / 1000),
  toleranceSeconds = 300,
): Promise<boolean> {
  if (!secret || !signatureHeader) return false;
  const parts = new Map<string, string>();
  for (const part of signatureHeader.split(",")) {
    const idx = part.indexOf("=");
    if (idx > 0) parts.set(part.slice(0, idx).trim(), part.slice(idx + 1).trim());
  }
  const timestamp = parts.get("t") ?? "";
  const signature = (parts.get("s") ?? "").toLowerCase();
  if (!timestamp || !signature) return false;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(nowSeconds - ts) > toleranceSeconds) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const digest = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`${timestamp}.${rawBody}`),
  );
  const expected = Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  return timingSafeEqual(expected, signature);
}

export function mapYCloudStatus(status: string | undefined): string {
  switch ((status ?? "").toLowerCase()) {
    case "accepted":
    case "sent":
      return "sent";
    case "delivered":
      return "delivered";
    case "read":
      return "read";
    case "failed":
      return "failed";
    default:
      return "sent";
  }
}

type YCloudPayload = {
  type?: string;
  whatsappInboundMessage?: {
    id?: string;
    wamid?: string;
    from?: string;
    type?: string;
    text?: { body?: string };
    button?: { text?: string };
    interactive?: {
      buttonReply?: { title?: string };
      listReply?: { title?: string };
    };
    customerProfile?: { name?: string };
  };
  whatsappMessage?: {
    id?: string;
    wamid?: string;
    status?: string;
  };
};

export function parseYCloudInbound(payload: unknown): YCloudInbound | null {
  const data = payload as YCloudPayload;
  if (data?.type !== "whatsapp.inbound_message.received") return null;
  const msg = data.whatsappInboundMessage;
  if (!msg?.from) return null;
  const text =
    msg.text?.body ??
    msg.button?.text ??
    msg.interactive?.buttonReply?.title ??
    msg.interactive?.listReply?.title ??
    "";
  return {
    from: msg.from.replace(/\D/g, ""),
    name: msg.customerProfile?.name,
    text,
    providerId: msg.wamid ?? msg.id,
    type: msg.type ?? "text",
  };
}

export function parseYCloudStatusUpdate(payload: unknown): YCloudStatusUpdate | null {
  const data = payload as YCloudPayload;
  if (data?.type !== "whatsapp.message.updated") return null;
  const msg = data.whatsappMessage;
  if (!msg) return null;
  return {
    providerId: msg.id,
    wamid: msg.wamid,
    status: mapYCloudStatus(msg.status),
  };
}

async function sendYCloudMessage(payload: Record<string, unknown>): Promise<YCloudSendResult> {
  const cfg = ycloudConfig();
  if (!cfg.apiKey || !cfg.from) return { ok: false, error: "ycloud_not_configured" };
  try {
    const res = await fetch(`${YCLOUD_API_BASE}/whatsapp/messages/sendDirectly`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-Key": cfg.apiKey,
      },
      body: JSON.stringify({ from: normalizeYCloudPhone(cfg.from), ...payload }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      id?: string;
      wamid?: string;
      message?: string;
      error?: { message?: string };
    };
    if (!res.ok) {
      return { ok: false, error: data.error?.message ?? data.message ?? `ycloud_http_${res.status}` };
    }
    return { ok: true, providerId: data.wamid ?? data.id };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "ycloud_send_failed" };
  }
}

export async function sendYCloudText(to: string, body: string): Promise<YCloudSendResult> {
  return sendYCloudMessage({
    to: normalizeYCloudPhone(to),
    type: "text",
    text: { body, preview_url: false },
  });
}

export async function sendYCloudTemplate(
  to: string,
  templateName: string,
  languageCode = "pt_BR",
  params: string[] = [],
): Promise<YCloudSendResult> {
  return sendYCloudMessage({
    to: normalizeYCloudPhone(to),
    type: "template",
    template: {
      name: templateName,
      language: { code: languageCode },
      components: params.length
        ? [
            {
              type: "body",
              parameters: params.map((text) => ({ type: "text", text })),
            },
          ]
        : [],
    },
  });
}
