import { describe, expect, it } from "vitest";
import {
  componentesDoEnvio,
  custoEstimado,
  dentroDoHorario,
  ehDescadastro,
  limiteDoTier,
  proximaEtapaCrm,
  proximaSituacao,
  telefoneOficial,
  validarModelo,
  variaveisDoTexto,
  type EntradaModelo,
} from "./regras";

const valido: EntradaModelo = {
  nome: "boas_vindas",
  categoria: "utilidade",
  cabecalho: "nenhum",
  cabecalhoTexto: null,
  corpo: "Oi {{1}}, sua turma {{2}} começa em breve.",
  exemplos: ["Maria", "Turma A"],
  rodape: null,
  botoes: [],
};

describe("telefoneOficial", () => {
  it("normaliza com 55 e nono dígito", () => {
    expect(telefoneOficial("62991234567")).toBe("5562991234567");
    expect(telefoneOficial("6291234567")).toBe("5562991234567");
  });
  it("devolve null se inválido", () => {
    expect(telefoneOficial("123")).toBeNull();
    expect(telefoneOficial(null)).toBeNull();
  });
});

describe("variaveisDoTexto", () => {
  it("lista em ordem e sem repetir", () => {
    expect(variaveisDoTexto("Oi {{1}}, sua turma {{2}} começa {{3}}. {{1}}")).toEqual([1, 2, 3]);
  });
});

describe("validarModelo", () => {
  it("aceita um modelo válido", () => expect(validarModelo(valido)).toBeNull());
  it("exige variáveis em sequência", () => {
    expect(validarModelo({ ...valido, corpo: "Oi {{1}} e {{3}}", exemplos: ["a", "b"] })).toContain("em sequência");
  });
  it("exige nome em minúsculas", () => {
    expect(validarModelo({ ...valido, nome: "Boas Vindas" })).toContain("letras minúsculas");
  });
  it("limita a 3 botões", () => {
    const b = { tipo: "resposta" as const, texto: "Ok" };
    expect(validarModelo({ ...valido, botoes: [b, b, b, b] })).toContain("3 botões");
  });
  it("não mistura tipos de botão", () => {
    const botoes = [
      { tipo: "url" as const, texto: "Site", url: "https://a.com" },
      { tipo: "resposta" as const, texto: "Ok" },
    ];
    expect(validarModelo({ ...valido, botoes })).toContain("mesmo tipo");
  });
  it("cabeçalho de texto não aceita variáveis", () => {
    expect(validarModelo({ ...valido, cabecalho: "texto", cabecalhoTexto: "Oi {{1}}" })).toBe(
      "O cabeçalho de texto não pode ter variáveis.",
    );
  });

  it("exige exemplo para cada variável", () => {
    expect(validarModelo({ ...valido, exemplos: ["Maria"] })).toContain("exemplo");
  });
});

describe("limiteDoTier", () => {
  it("mapeia os tiers", () => {
    expect(limiteDoTier("TIER_1K")).toBe(1000);
    expect(limiteDoTier("TIER_2K")).toBe(2000);
    expect(limiteDoTier("TIER_10K")).toBe(10000);
    expect(limiteDoTier("TIER_100K")).toBe(100000);
    expect(limiteDoTier(undefined)).toBe(250);
    expect(limiteDoTier("TIER_UNLIMITED")).toBe(100000);
  });
});

describe("custoEstimado", () => {
  it("multiplica pelo preço da categoria", () => {
    expect(custoEstimado(10, "marketing", { utilidade: 6800, marketing: 62500 })).toBe(625000);
  });
});

describe("dentroDoHorario", () => {
  it("vale de 8h a 20h de São Paulo", () => {
    expect(dentroDoHorario(new Date("2026-12-09T10:59:00Z"))).toBe(false);
    expect(dentroDoHorario(new Date("2026-12-09T11:00:00Z"))).toBe(true);
    expect(dentroDoHorario(new Date("2026-12-09T23:00:00Z"))).toBe(false);
  });
});

describe("proximaSituacao", () => {
  it("só anda para frente", () => {
    expect(proximaSituacao("lido", "entregue")).toBeNull();
    expect(proximaSituacao("enviado", "lido")).toBe("lido");
    expect(proximaSituacao("entregue", "falhou")).toBeNull();
    expect(proximaSituacao("enviando", "falhou")).toBe("falhou");
  });
});

describe("ehDescadastro", () => {
  it("reconhece os gatilhos", () => {
    expect(ehDescadastro("  Sair ")).toBe(true);
    expect(ehDescadastro("PARE")).toBe(true);
    expect(ehDescadastro("Não quero receber")).toBe(true);
    expect(ehDescadastro("quero parar de receber")).toBe(false);
  });
});

describe("componentesDoEnvio", () => {
  it("monta header de vídeo e body", () => {
    const link = "https://x.com/v";
    expect(componentesDoEnvio({ cabecalho: "video" }, ["A", "B"], link)).toEqual([
      { type: "header", parameters: [{ type: "video", video: { link } }] },
      { type: "body", parameters: [{ type: "text", text: "A" }, { type: "text", text: "B" }] },
    ]);
  });
  it("sem mídia e sem parâmetros devolve vazio", () => {
    expect(componentesDoEnvio({ cabecalho: "nenhum" }, [], null)).toEqual([]);
  });
});

describe("proximaEtapaCrm", () => {
  it("primeira resposta vira nova", () => expect(proximaEtapaCrm(null, false)).toBe("nova"));
  it("sem etapa e já descadastrado vira saiu", () => expect(proximaEtapaCrm(null, false, true)).toBe("saiu"));
  it("resolvida e sem_interesse voltam para nova", () => {
    expect(proximaEtapaCrm("resolvida", false)).toBe("nova");
    expect(proximaEtapaCrm("sem_interesse", false)).toBe("nova");
  });
  it("em_atendimento, nova e saiu ficam como estão", () => {
    expect(proximaEtapaCrm("em_atendimento", false)).toBe("em_atendimento");
    expect(proximaEtapaCrm("nova", false)).toBe("nova");
    expect(proximaEtapaCrm("saiu", false)).toBe("saiu");
  });
  it("descadastro sempre vira saiu", () => {
    for (const e of [null, "nova", "em_atendimento", "resolvida", "sem_interesse", "saiu"] as const) {
      expect(proximaEtapaCrm(e, true)).toBe("saiu");
    }
  });
});
