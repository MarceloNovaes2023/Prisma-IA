import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  mapYCloudStatus,
  normalizeYCloudPhone,
  parseYCloudInbound,
  parseYCloudStatusUpdate,
  sendYCloudText,
  verifyYCloudSignature,
} from "../lib/ycloud";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("ycloud", () => {
  it("valida assinatura t=,s= HMAC-SHA256", async () => {
    const secret = "test-secret";
    const rawBody = JSON.stringify({ type: "whatsapp.inbound_message.received" });
    const t = 1760000000;
    const s = createHmac("sha256", secret).update(`${t}.${rawBody}`).digest("hex");
    await expect(
      verifyYCloudSignature(rawBody, `t=${t},s=${s}`, secret, t),
    ).resolves.toBe(true);
    await expect(
      verifyYCloudSignature(rawBody, `t=${t},s=${"0".repeat(64)}`, secret, t),
    ).resolves.toBe(false);
    await expect(
      verifyYCloudSignature(rawBody, `t=${t},s=${s}`, secret, t + 10000),
    ).resolves.toBe(false);
  });

  it("extrai mensagem inbound", () => {
    const inbound = parseYCloudInbound({
      type: "whatsapp.inbound_message.received",
      whatsappInboundMessage: {
        wamid: "wamid.test",
        from: "+5511999999999",
        type: "text",
        text: { body: "Olá" },
        customerProfile: { name: "Cliente Teste" },
      },
    });
    expect(inbound).toEqual({
      from: "5511999999999",
      name: "Cliente Teste",
      text: "Olá",
      providerId: "wamid.test",
      type: "text",
    });
  });

  it("extrai atualização de status e mapeia accepted para sent", () => {
    expect(mapYCloudStatus("accepted")).toBe("sent");
    expect(mapYCloudStatus("delivered")).toBe("delivered");
    expect(
      parseYCloudStatusUpdate({
        type: "whatsapp.message.updated",
        whatsappMessage: { id: "msg-1", wamid: "wamid.1", status: "accepted" },
      }),
    ).toEqual({ providerId: "msg-1", wamid: "wamid.1", status: "sent" });
  });

  it("normaliza telefone para E.164", () => {
    expect(normalizeYCloudPhone("55 (11) 99999-9999")).toBe("+5511999999999");
  });

  it("envia texto usando YCLOUD_API_KEY e YCLOUD_FROM do ambiente", async () => {
    vi.stubEnv("YCLOUD_API_KEY", "test-api-key");
    vi.stubEnv("YCLOUD_FROM", "5511888888888");
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ wamid: "wamid.sent" }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await sendYCloudText("5511999999999", "Oi");
    expect(result).toEqual({ ok: true, providerId: "wamid.sent" });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("/whatsapp/messages/sendDirectly");
    expect((init.headers as Record<string, string>)["X-API-Key"]).toBe("test-api-key");
    expect(JSON.parse(String(init.body))).toMatchObject({
      from: "+5511888888888",
      to: "+5511999999999",
      type: "text",
      text: { body: "Oi" },
    });
  });
});
