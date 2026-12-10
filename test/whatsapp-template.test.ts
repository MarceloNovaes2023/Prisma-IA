import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  followupSenderLabel,
  getFollowupTemplateName,
  sendFollowupMessage,
  sendWhatsAppTemplate,
  sendWhatsAppText,
} from "@/lib/whatsapp";

type FetchCall = { url: string; init: RequestInit };
const calls: FetchCall[] = [];
let fetchImpl: (url: string, init?: RequestInit) => Promise<Response> = async () =>
  new Response(JSON.stringify({ messages: [{ id: "wamid.test123" }] }), { status: 200 });

function stubFetch() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, init: init ?? {} });
      return fetchImpl(url, init);
    }),
  );
}

function setCloudEnv() {
  process.env.WHATSAPP_TOKEN = "token-teste";
  process.env.WHATSAPP_PHONE_NUMBER_ID = "1503122942879715";
}

beforeEach(() => {
  calls.length = 0;
  fetchImpl = async () =>
    new Response(JSON.stringify({ messages: [{ id: "wamid.test123" }] }), { status: 200 });
  setCloudEnv();
  delete process.env.WHATSAPP_TEMPLATE_FOLLOWUP;
  stubFetch();
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.WHATSAPP_TOKEN;
  delete process.env.WHATSAPP_PHONE_NUMBER_ID;
  delete process.env.WHATSAPP_TEMPLATE_FOLLOWUP;
});

describe("template de follow-up (Meta)", () => {
  it("usa o nome padrão prisma_followup e permite trocar por env", () => {
    expect(getFollowupTemplateName()).toBe("prisma_followup");
    process.env.WHATSAPP_TEMPLATE_FOLLOWUP = "outro_template";
    expect(getFollowupTemplateName()).toBe("outro_template");
  });

  it("envia template com os 3 parâmetros no formato da Cloud API", async () => {
    const result = await sendWhatsAppTemplate("+55 11 99837-1823", [
      "Lucas",
      "Ana Paula, da PRISMA IA",
      "Oi Lucas, separei o dossiê completo.",
    ]);
    expect(result.ok).toBe(true);
    expect(result.providerId).toBe("wamid.test123");
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(
      "https://graph.facebook.com/v21.0/1503122942879715/messages",
    );
    const body = JSON.parse(String(calls[0].init.body));
    expect(body).toMatchObject({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: "5511998371823",
      type: "template",
      template: {
        name: "prisma_followup",
        language: { code: "pt_BR" },
        components: [
          {
            type: "body",
            parameters: [
              { type: "text", text: "Lucas" },
              { type: "text", text: "Ana Paula, da PRISMA IA" },
              { type: "text", text: "Oi Lucas, separei o dossiê completo." },
            ],
          },
        ],
      },
    });
  });

  it("em modo sandbox não chama a rede", async () => {
    delete process.env.WHATSAPP_TOKEN;
    delete process.env.WHATSAPP_PHONE_NUMBER_ID;
    const result = await sendWhatsAppTemplate("+55 11 99837-1823", ["Lucas", "Ana", "Oi"]);
    expect(result.ok).toBe(true);
    expect(result.mode).toBe("sandbox");
    expect(calls).toHaveLength(0);
  });

  it("monta o rótulo do remetente e trata dono genérico", () => {
    expect(followupSenderLabel("Ana Paula")).toBe("Ana, da PRISMA IA");
    expect(followupSenderLabel("Fila de entrada")).toBe("Time de atendimento, da PRISMA IA");
    expect(followupSenderLabel(null)).toBe("Time de atendimento, da PRISMA IA");
    expect(followupSenderLabel("")).toBe("Time de atendimento, da PRISMA IA");
  });
});

describe("sendFollowupMessage (template com fallback para texto)", () => {
  it("quando o template aceita, não tenta texto", async () => {
    const result = await sendFollowupMessage(
      "+55 11 99837-1823",
      "Oi Lucas, separei o dossiê completo.",
      "Lucas",
      "Ana Paula",
    );
    expect(result.ok).toBe(true);
    expect(calls).toHaveLength(1);
    expect(JSON.parse(String(calls[0].init.body)).type).toBe("template");
  });

  it("quando o template falha (ex.: ainda não aprovado), cai para texto", async () => {
    fetchImpl = async (url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}"));
      if (body.type === "template") {
        return new Response(
          JSON.stringify({ error: { message: "Template does not exist", code: 132001 } }),
          { status: 400 },
        );
      }
      return new Response(JSON.stringify({ messages: [{ id: "wamid.texto" }] }), {
        status: 200,
      });
    };
    const result = await sendFollowupMessage(
      "+55 11 99837-1823",
      "Oi Lucas, separei o dossiê completo.",
      "Lucas",
      "Ana Paula",
    );
    expect(result.ok).toBe(true);
    expect(result.providerId).toBe("wamid.texto");
    expect(calls).toHaveLength(2);
    expect(JSON.parse(String(calls[0].init.body)).type).toBe("template");
    expect(JSON.parse(String(calls[1].init.body)).type).toBe("text");
  });

  it("quando template e texto falham, devolve os dois erros", async () => {
    fetchImpl = async () =>
      new Response(JSON.stringify({ error: { message: "Service Unavailable" } }), {
        status: 503,
      });
    const result = await sendFollowupMessage("+55 11 99837-1823", "Oi", "Lucas", "Ana Paula");
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/template:.*texto:/);
    expect(calls).toHaveLength(2);
  });

  it("não deixa o parâmetro da mensagem estourar o limite do template", async () => {
    const long = "x".repeat(5000);
    await sendFollowupMessage("+55 11 99837-1823", long, "Lucas", "Ana Paula");
    const body = JSON.parse(String(calls[0].init.body));
    const params = body.template.components[0].parameters as { text: string }[];
    expect(params[2].text.length).toBeLessThanOrEqual(700);
  });
});

describe("sendWhatsAppText continua igual", () => {
  it("envia texto livre no formato antigo", async () => {
    const result = await sendWhatsAppText("+55 11 99837-1823", "Oi, tudo bem?");
    expect(result.ok).toBe(true);
    const body = JSON.parse(String(calls[0].init.body));
    expect(body).toMatchObject({ type: "text", text: { body: "Oi, tudo bem?" } });
  });
});
