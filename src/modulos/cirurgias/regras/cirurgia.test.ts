import { describe, expect, it } from "vitest";
import { diasAte, ehCirurgico, faltaPagar, pendencias, rotuloDia, situacaoDoPaciente, textoDias, type Checklist } from "./cirurgia";

const completo: Checklist = {
  entradaPaga: true,
  contratoAssinado: true,
  examesSangue: true,
  riscoCirurgico: true,
  consultaPresencial: true,
  lancadoAmigo: true,
};
const hoje = "2027-01-10";

describe("ehCirurgico", () => {
  it("só paciente modelo de transplante", () => {
    expect(ehCirurgico({ tipo: "paciente_modelo", nome: "Transplante de Barba" })).toBe(true);
    expect(ehCirurgico({ tipo: "paciente_modelo", nome: "Tratamento Capilar" })).toBe(false);
    expect(ehCirurgico({ tipo: "pos_graduacao", nome: "Pós em Tricologia e Transplante Capilar" })).toBe(false);
  });
});

describe("situacaoDoPaciente", () => {
  const s = (checklist: Checklist, dia: string | null, realizada = false) => situacaoDoPaciente({ checklist, dia, realizada }, hoje);
  const falta = { ...completo, examesSangue: false };
  it("pronto, urgente até 15 dias e em preparo depois", () => {
    expect(s(completo, "2027-01-23")).toBe("pronto");
    expect(s(falta, "2027-01-25")).toBe("urgente");
    expect(s(falta, "2027-01-26")).toBe("em_preparo");
    expect(s(falta, hoje)).toBe("urgente");
  });
  it("sem data, data que passou e realizada", () => {
    expect(s(completo, null)).toBe("sem_data");
    expect(s(completo, "2027-01-09")).toBe("passou");
    expect(s(falta, "2027-01-09", true)).toBe("realizada");
    expect(s(falta, null, true)).toBe("realizada");
  });
});

describe("textos e valores", () => {
  it("lista o que falta, na ordem do checklist", () => {
    expect(pendencias({ ...completo, lancadoAmigo: false, examesSangue: false })).toEqual(["examesSangue", "lancadoAmigo"]);
  });
  it("falta pagar nunca fica negativo", () => {
    expect(faltaPagar("5500.00", "500.00")).toBe("5000.00");
    expect(faltaPagar("5500.10", "5500.00")).toBe("0.10");
    expect(faltaPagar("5500.00", "6000.00")).toBe("0.00");
  });
  it("dias e rótulo da data", () => {
    expect(diasAte("2027-02-01", "2027-01-31")).toBe(1);
    expect([textoDias(1), textoDias(0), textoDias(-2)]).toEqual(["em 1 dia", "hoje", "há 2 dias"]);
    expect(rotuloDia("2027-01-23")).toBe("Sáb 23 jan");
  });
});
