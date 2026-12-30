import { describe, expect, it } from "vitest";
import { esquemaDataCirurgia, esquemaPasso, esquemaValorRecebido } from "./cirurgia";

describe("esquemas de cirurgia", () => {
  it("data de cirurgia válida", () => {
    expect(esquemaDataCirurgia.parse({ dia: "2027-01-23", descricao: " Turma 4 ", vagas: "2" })).toEqual({ dia: "2027-01-23", descricao: "Turma 4", vagas: 2 });
  });
  it("recusa dia que não existe, turma vazia e vagas fora do limite", () => {
    const r = esquemaDataCirurgia.safeParse({ dia: "2027-02-30", descricao: " ", vagas: "0" });
    expect(r.error?.issues.map((i) => i.path[0])).toEqual(["dia", "descricao", "vagas"]);
    expect(esquemaDataCirurgia.safeParse({ dia: "2027-02-20", descricao: "T", vagas: "" }).success).toBe(false);
  });
  it("só aceita itens do checklist, nunca outra coluna", () => {
    expect(esquemaPasso.safeParse("examesSangue").success).toBe(true);
    expect(esquemaPasso.safeParse("vendaId").success).toBe(false);
  });
  it("valor recebido", () => {
    expect(esquemaValorRecebido.parse("5.500,00")).toBe("5500.00");
    expect(esquemaValorRecebido.parse("")).toBe("0.00");
    expect(esquemaValorRecebido.safeParse("abc").success).toBe(false);
  });
});
