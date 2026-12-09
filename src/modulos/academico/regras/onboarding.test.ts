import { describe, expect, it } from "vitest";
import { onboardingPendente, precisaTarefaOnboarding, somarDias, statusOnboarding, tituloTarefaOnboarding } from "./onboarding";

const tarefa = (extra: Partial<{ concluidaEm: Date | null; excluidoEm: Date | null }> = {}) => ({
  id: "t1",
  listaId: "l1",
  concluidaEm: null,
  excluidoEm: null,
  ...extra,
});
const dia = new Date("2026-12-09T12:00:00Z");

describe("statusOnboarding", () => {
  it("sem tarefa, vale a data da matrícula", () => {
    expect(statusOnboarding({ onboardingEm: null, tarefaOnboarding: null })).toEqual({ realizado: false, tarefaHref: null });
    expect(statusOnboarding({ onboardingEm: dia, tarefaOnboarding: null })).toEqual({ realizado: true, tarefaHref: null });
  });

  it("com tarefa viva, vale a tarefa, mesmo com data na matrícula", () => {
    expect(statusOnboarding({ onboardingEm: dia, tarefaOnboarding: tarefa() })).toEqual({
      realizado: false,
      tarefaHref: "/tarefas/listas/l1?tarefa=t1",
    });
    expect(statusOnboarding({ onboardingEm: null, tarefaOnboarding: tarefa({ concluidaEm: dia }) }).realizado).toBe(true);
  });

  it("tarefa excluída volta a valer a data", () => {
    expect(statusOnboarding({ onboardingEm: null, tarefaOnboarding: tarefa({ excluidoEm: dia, concluidaEm: dia }) })).toEqual({
      realizado: false,
      tarefaHref: null,
    });
  });
});

describe("precisaTarefaOnboarding", () => {
  const base = { situacao: "ativa", situacaoTurma: "em_andamento", onboardingEm: null, tarefaOnboarding: null };
  it("matrícula ativa em turma aberta, sem nada, precisa", () => {
    expect(precisaTarefaOnboarding(base)).toBe(true);
    expect(precisaTarefaOnboarding({ ...base, situacaoTurma: "planejada" })).toBe(true);
  });
  it("não precisa se já tem tarefa viva, data, turma fechada ou matrícula não ativa", () => {
    expect(precisaTarefaOnboarding({ ...base, tarefaOnboarding: tarefa() })).toBe(false);
    expect(precisaTarefaOnboarding({ ...base, onboardingEm: dia })).toBe(false);
    expect(precisaTarefaOnboarding({ ...base, situacaoTurma: "concluida" })).toBe(false);
    expect(precisaTarefaOnboarding({ ...base, situacao: "cancelada" })).toBe(false);
  });
  it("tarefa excluída: precisa de novo", () => {
    expect(precisaTarefaOnboarding({ ...base, tarefaOnboarding: tarefa({ excluidoEm: dia }) })).toBe(true);
  });
});

describe("onboardingPendente", () => {
  const base = { situacao: "ativa", situacaoTurma: "em_andamento", onboardingEm: null, tarefaOnboarding: tarefa() };
  it("tarefa aberta é pendente; concluída não", () => {
    expect(onboardingPendente(base)).toBe(true);
    expect(onboardingPendente({ ...base, tarefaOnboarding: tarefa({ concluidaEm: dia }) })).toBe(false);
  });
  it("turma concluída ou matrícula cancelada não entra", () => {
    expect(onboardingPendente({ ...base, situacaoTurma: "concluida" })).toBe(false);
    expect(onboardingPendente({ ...base, situacao: "cancelada" })).toBe(false);
  });
});

describe("tituloTarefaOnboarding e somarDias", () => {
  it("monta o título e corta em 200", () => {
    expect(tituloTarefaOnboarding(" Ana ", "5ª turma", "Pós TC&T")).toBe("Onboarding — Ana (Pós TC&T · 5ª turma)");
    expect(tituloTarefaOnboarding("x".repeat(300), "t", "p")).toHaveLength(200);
  });
  it("soma dias atravessando mês e ano", () => {
    expect(somarDias("2026-12-30", 3)).toBe("2027-01-02");
    expect(somarDias("2026-02-27", 3)).toBe("2026-03-02");
  });
});
