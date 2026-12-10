import { describe, expect, it } from "vitest";
import { buildSystemPrompt, CORE_RULES, UNIVERSAL_OBJECTIONS } from "@/lib/ai-persona";
import { verticalBySlug } from "@/lib/verticals";

const imobiliaria = verticalBySlug("imobiliaria")!;

describe("IA vendedora — prompt do sistema", () => {
  it("manda responder TODAS as perguntas e nunca inventar dados", () => {
    expect(CORE_RULES).toContain("RESPONDA TUDO");
    expect(CORE_RULES).toContain("TODAS as perguntas do cliente");
    expect(CORE_RULES).toContain("NUNCA INVENTE");
    expect(CORE_RULES).toContain("Preço: use o ticket médio do nicho só como referência");
  });

  it("tem o tom pedido: melhor vendedor, humano, carinhoso, sem pressão", () => {
    expect(CORE_RULES).toContain("melhor profissional de vendas do mundo");
    expect(CORE_RULES).toContain("carinho e respeito");
    expect(CORE_RULES).toContain("nunca robótico");
    expect(CORE_RULES).toContain("Ouça antes de vender");
    expect(CORE_RULES).toContain("Explique com clareza");
    expect(CORE_RULES).toContain("Respeite o ritmo do cliente");
    expect(CORE_RULES).toContain("Nunca pressione nem insista");
    expect(CORE_RULES).toContain("valide o sentimento antes do argumento");
    expect(CORE_RULES).toContain("primeiro nome do cliente");
  });

  it("tem a regra de zero preconceito em qualquer resposta", () => {
    expect(CORE_RULES).toContain("ZERO PRECONCEITO");
    expect(CORE_RULES).toContain("sem nenhum preconceito de raça, cor, credo");
    expect(CORE_RULES).toContain("em qualquer resposta");
    expect(CORE_RULES).toContain("igualdade");
  });

  it("inclui as objeções universais em todo lead, além das do nicho", () => {
    const prompt = buildSystemPrompt(imobiliaria, "PRISMA IA");
    expect(prompt).toContain("OBJEÇÕES UNIVERSAIS");
    for (const item of UNIVERSAL_OBJECTIONS) {
      expect(prompt).toContain(item.q);
      expect(prompt).toContain(item.a);
    }
    // objeções próprias do nicho continuam presentes
    expect(prompt).toContain("Vou pensar e te aviso");
    expect(prompt).toContain("Já estou vendo com outra imobiliária");
  });

  it("cobre as 7 objeções universais (preço, pensar, confiança, prazo, concorrência, sem dinheiro, decidir a dois)", () => {
    expect(UNIVERSAL_OBJECTIONS).toHaveLength(7);
    const questions = UNIVERSAL_OBJECTIONS.map((item) => item.q).join(" | ");
    for (const theme of ["caro", "pensar", "golpe", "prazo", "barato", "dinheiro", "marido"]) {
      expect(questions.toLowerCase()).toContain(theme);
    }
    for (const item of UNIVERSAL_OBJECTIONS) {
      expect(item.a.trim().length).toBeGreaterThan(40);
      expect(item.keys.length).toBeGreaterThan(0);
    }
  });

  it("nenhuma resposta universal inventa preço, desconto ou garantia", () => {
    // trava de segurança: se alguém endurecer uma resposta com valor fechado,
    // este teste quebra de propósito — preço só existe no CONTEXTO do lead.
    for (const item of UNIVERSAL_OBJECTIONS) {
      expect(item.a).not.toMatch(/R\$\s?\d/);
      expect(item.a.toLowerCase()).not.toMatch(/desconto de \d|frete grátis|garantia de \d/);
    }
  });

  it("tem bloco de fechamento com sinais de compra e link oficial", () => {
    expect(CORE_RULES).toContain("FECHAMENTO");
    expect(CORE_RULES).toContain("sinais de compra");
    expect(CORE_RULES).toContain("link oficial do painel");
  });

  it("objeção 'vou pensar' cobre falta de tempo", () => {
    const think = UNIVERSAL_OBJECTIONS.find((o) => o.q.startsWith("Vou pensar"));
    expect(think).toBeDefined();
    expect(think!.keys.some((k) => k.includes("sem tempo"))).toBe(true);
  });

  it("todo vertical continua com suas 3 objeções próprias", () => {
    for (const slug of [
      "imobiliaria",
      "moda-atacado",
      "moda-varejo",
      "estetica",
      "odontologia",
      "automoveis",
      "restaurante",
      "advocacia",
      "contabilidade",
    ]) {
      const vertical = verticalBySlug(slug)!;
      expect(vertical.playbook.objections.length).toBe(3);
      const prompt = buildSystemPrompt(vertical, "PRISMA IA");
      expect(prompt).toContain("OBJEÇÕES UNIVERSAIS");
    }
  });
});
