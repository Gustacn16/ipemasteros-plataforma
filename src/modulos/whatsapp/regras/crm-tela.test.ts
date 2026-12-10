import { describe, expect, it } from "vitest";
import { iniciais, resumirTexto, tempoRelativo } from "./crm-tela";

describe("resumirTexto", () => {
  it("mantém texto curto e junta quebras de linha", () => {
    expect(resumirTexto("oi\n tudo   bem?")).toBe("oi tudo bem?");
  });
  it("corta em 80 caracteres com reticências", () => {
    const r = resumirTexto("a".repeat(200));
    expect(r.length).toBe(80);
    expect(r.endsWith("…")).toBe(true);
  });
});

describe("iniciais", () => {
  it("usa primeira e última palavra", () => {
    expect(iniciais("maria da Silva")).toBe("MS");
    expect(iniciais("João")).toBe("J");
    expect(iniciais("  ")).toBe("?");
  });
});

describe("tempoRelativo", () => {
  const agora = new Date("2026-12-10T12:00:00Z");
  const antes = (ms: number) => new Date(agora.getTime() - ms);
  it("escala de agora a meses", () => {
    expect(tempoRelativo(antes(30_000), agora)).toBe("agora");
    expect(tempoRelativo(antes(5 * 60_000), agora)).toBe("há 5 min");
    expect(tempoRelativo(antes(3 * 3_600_000), agora)).toBe("há 3 h");
    expect(tempoRelativo(antes(30 * 3_600_000), agora)).toBe("ontem");
    expect(tempoRelativo(antes(4 * 86_400_000), agora)).toBe("há 4 dias");
    expect(tempoRelativo(antes(65 * 86_400_000), agora)).toBe("há 2 meses");
  });
  it("data no futuro vira agora", () => {
    expect(tempoRelativo(new Date(agora.getTime() + 5000), agora)).toBe(
      "agora",
    );
  });
});
