// Onboarding do aluno (spec 2026-12-09-onboarding-aluno).
// Com tarefa viva, o status é o da tarefa; sem tarefa, vale a data própria da matrícula.

export type TarefaOnboarding = { id: string; listaId: string; concluidaEm: Date | null; excluidoEm: Date | null };

export type FonteOnboarding = { onboardingEm: Date | null; tarefaOnboarding: TarefaOnboarding | null };

export type StatusOnboarding = { realizado: boolean; tarefaHref: string | null };

const tarefaViva = (t: TarefaOnboarding | null) => (t && !t.excluidoEm ? t : null);

export function statusOnboarding(f: FonteOnboarding): StatusOnboarding {
  const tarefa = tarefaViva(f.tarefaOnboarding);
  if (tarefa) return { realizado: !!tarefa.concluidaEm, tarefaHref: `/tarefas/listas/${tarefa.listaId}?tarefa=${tarefa.id}` };
  return { realizado: !!f.onboardingEm, tarefaHref: null };
}

const TURMA_ABERTA = ["planejada", "em_andamento"];

/** Matrícula ativa em turma aberta, ainda sem onboarding nem tarefa viva. */
export function precisaTarefaOnboarding(m: FonteOnboarding & { situacao: string; situacaoTurma: string }): boolean {
  return m.situacao === "ativa" && TURMA_ABERTA.includes(m.situacaoTurma) && !m.onboardingEm && !tarefaViva(m.tarefaOnboarding);
}

/** Matrícula que entra na lista de pendentes da visão geral. */
export function onboardingPendente(m: FonteOnboarding & { situacao: string; situacaoTurma: string }): boolean {
  return m.situacao === "ativa" && TURMA_ABERTA.includes(m.situacaoTurma) && !statusOnboarding(m).realizado;
}

export function tituloTarefaOnboarding(aluno: string, turma: string, produto: string): string {
  const titulo = `Onboarding — ${aluno.trim()} (${produto.trim()} · ${turma.trim()})`;
  return titulo.length > 200 ? `${titulo.slice(0, 199)}…` : titulo;
}

/** Dia "aaaa-mm-dd" somando dias corridos a outro dia "aaaa-mm-dd". */
export function somarDias(dia: string, dias: number): string {
  const [a, m, d] = dia.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
}

export const PRAZO_ONBOARDING_DIAS = 3;
export const NOME_ESPACO_ACADEMICO = "Acadêmico";
export const NOME_LISTA_ONBOARDING = "Onboarding de alunos";
