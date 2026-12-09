import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { registrarAuditoria } from "@/lib/auditoria";
import { ErroNegocio } from "@/lib/erros";
import { PAPEIS, temPermissao } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import type { UsuarioAtual } from "@/lib/sessao";
import { diaEmSaoPaulo } from "@/modulos/tarefas/regras/prazo";
import { STATUS_PADRAO } from "@/modulos/tarefas/regras/status";
import { proximaOrdem } from "@/modulos/tarefas/servicos/ordem";
import {
  NOME_ESPACO_ACADEMICO,
  NOME_LISTA_ONBOARDING,
  PRAZO_ONBOARDING_DIAS,
  onboardingPendente,
  precisaTarefaOnboarding,
  somarDias,
  statusOnboarding,
  tituloTarefaOnboarding,
} from "../regras/onboarding";
import { MENSAGEM_NAO_ENCONTRADO, exigirPermissaoAcademico, paraDia } from "./acesso";

// Onboarding do aluno (spec 2026-12-09-onboarding-aluno). A tarefa nasce aqui, direto no banco,
// porque quem matricula (comercial na venda, acadêmico na ficha) nem sempre usa o módulo Tarefas.

type Tx = Prisma.TransactionClient;

/** Para `include` (os campos simples da matrícula já vêm junto). */
export const incluirOnboarding = {
  tarefaOnboarding: { select: { id: true, listaId: true, concluidaEm: true, excluidoEm: true } },
} as const;

/** Para `select`. */
export const selecaoOnboarding = { onboardingEm: true, ...incluirOnboarding } as const;

/** Acha (ou cria) o espaço Acadêmico e a lista de onboarding. */
async function garantirListaOnboarding(tx: Tx, usuarioId: string): Promise<string> {
  let espaco = await tx.espaco.findFirst({ where: { nome: NOME_ESPACO_ACADEMICO, excluidoEm: null }, select: { id: true } });
  if (!espaco) {
    const papeis = PAPEIS.filter((p) => temPermissao(p, "academico:gerenciar"));
    const equipe = await tx.usuario.findMany({ where: { ativo: true, papel: { in: [...papeis] } }, select: { id: true } });
    const membros = [...new Set([usuarioId, ...equipe.map((u) => u.id)])];
    const maior = await tx.espaco.aggregate({ _max: { ordem: true }, where: { excluidoEm: null } });
    espaco = await tx.espaco.create({
      data: {
        nome: NOME_ESPACO_ACADEMICO,
        cor: "#2563eb",
        ordem: proximaOrdem(maior._max.ordem),
        membros: { create: membros.map((id) => ({ usuarioId: id })) },
      },
      select: { id: true },
    });
    await registrarAuditoria(
      { usuarioId, acao: "espaco.criado", entidade: "Espaco", entidadeId: espaco.id, diff: { nome: NOME_ESPACO_ACADEMICO, origem: "onboarding" } },
      tx,
    );
  }
  const lista = await tx.lista.findFirst({ where: { espacoId: espaco.id, nome: NOME_LISTA_ONBOARDING, excluidoEm: null }, select: { id: true } });
  if (lista) return lista.id;
  const maior = await tx.lista.aggregate({ _max: { ordem: true }, where: { espacoId: espaco.id, excluidoEm: null } });
  const nova = await tx.lista.create({
    data: {
      espacoId: espaco.id,
      nome: NOME_LISTA_ONBOARDING,
      ordem: proximaOrdem(maior._max.ordem),
      status: { create: STATUS_PADRAO.map((s, i) => ({ ...s, ordem: i + 1 })) },
    },
    select: { id: true },
  });
  return nova.id;
}

/** Cria a tarefa de onboarding da matrícula, se ela precisa. Roda dentro da transação de quem matricula. */
export async function criarTarefaOnboarding(tx: Tx, usuarioId: string, matriculaId: string, listaIdPronta?: string): Promise<boolean> {
  const m = await tx.matricula.findUnique({
    where: { id: matriculaId },
    select: {
      situacao: true,
      ...selecaoOnboarding,
      aluno: { select: { nome: true } },
      turma: { select: { nome: true, situacao: true, excluidoEm: true, produto: { select: { nome: true } } } },
    },
  });
  if (!m || m.turma.excluidoEm) return false;
  if (!precisaTarefaOnboarding({ ...m, situacaoTurma: m.turma.situacao })) return false;

  const listaId = listaIdPronta ?? (await garantirListaOnboarding(tx, usuarioId));
  const statusInicial = await tx.statusLista.findFirst({ where: { listaId, tipo: "aberto" }, orderBy: { ordem: "asc" }, select: { id: true } });
  if (!statusInicial) throw new ErroNegocio(`A lista "${NOME_LISTA_ONBOARDING}" não tem status aberto.`);
  const maior = await tx.tarefa.aggregate({ _max: { ordem: true }, where: { listaId, statusId: statusInicial.id } });
  const tarefa = await tx.tarefa.create({
    data: {
      listaId,
      titulo: tituloTarefaOnboarding(m.aluno.nome, m.turma.nome, m.turma.produto.nome),
      descricao: "Aluno novo na turma. Fazer o onboarding e concluir esta tarefa: o Acadêmico passa a mostrar \"Onboarding realizado\".",
      statusId: statusInicial.id,
      ordem: proximaOrdem(maior._max.ordem),
      dataEntrega: paraDia(somarDias(diaEmSaoPaulo(new Date()), PRAZO_ONBOARDING_DIAS)),
      criadoPorId: usuarioId,
    },
    select: { id: true },
  });
  await tx.matricula.update({ where: { id: matriculaId }, data: { tarefaOnboardingId: tarefa.id } });
  return true;
}

/** Marca ou desmarca o onboarding. Com tarefa viva, conclui ou reabre a tarefa. */
export async function definirOnboarding(ator: UsuarioAtual, matriculaId: string, realizado: boolean) {
  exigirPermissaoAcademico(ator, "academico:gerenciar");
  await prisma.$transaction(async (tx) => {
    const m = await tx.matricula.findUnique({ where: { id: matriculaId }, select: { id: true, ...selecaoOnboarding } });
    if (!m) throw new ErroNegocio(MENSAGEM_NAO_ENCONTRADO);
    const tarefa = m.tarefaOnboarding && !m.tarefaOnboarding.excluidoEm ? m.tarefaOnboarding : null;
    if (tarefa) {
      if (!!tarefa.concluidaEm === realizado) return;
      const [destino, atual] = await Promise.all([
        tx.statusLista.findFirst({
          where: { listaId: tarefa.listaId, tipo: realizado ? "concluido" : "aberto" },
          orderBy: { ordem: "asc" },
          select: { id: true, nome: true },
        }),
        tx.tarefa.findUnique({ where: { id: tarefa.id }, select: { status: { select: { nome: true } } } }),
      ]);
      if (!destino) throw new ErroNegocio("A lista da tarefa de onboarding não tem esse status.");
      const maior = await tx.tarefa.aggregate({ _max: { ordem: true }, where: { listaId: tarefa.listaId, statusId: destino.id } });
      await tx.historicoTarefa.create({
        data: { tarefaId: tarefa.id, usuarioId: ator.id, campo: "status", valorAntes: atual?.status.nome ?? Prisma.DbNull, valorDepois: destino.nome },
      });
      await tx.tarefa.update({
        where: { id: tarefa.id },
        data: { statusId: destino.id, concluidaEm: realizado ? new Date() : null, ordem: proximaOrdem(maior._max.ordem) },
      });
    } else {
      await tx.matricula.update({ where: { id: matriculaId }, data: { onboardingEm: realizado ? new Date() : null } });
    }
    await registrarAuditoria(
      { usuarioId: ator.id, acao: "matricula.onboarding", entidade: "Matricula", entidadeId: matriculaId, diff: { realizado } },
      tx,
    );
  });
}

const filtroTurmaAberta = { excluidoEm: null, situacao: { in: ["planejada", "em_andamento"] as ("planejada" | "em_andamento")[] }, produto: { excluidoEm: null } };

/** Matrículas ativas em turmas abertas com onboarding pendente, para a visão geral. */
export async function listarOnboardingPendente(ator: UsuarioAtual) {
  exigirPermissaoAcademico(ator, "academico:ver");
  const matriculas = await prisma.matricula.findMany({
    where: { situacao: "ativa", turma: filtroTurmaAberta },
    orderBy: [{ criadoEm: "asc" }],
    select: {
      id: true,
      situacao: true,
      criadoEm: true,
      ...selecaoOnboarding,
      aluno: { select: { id: true, nome: true } },
      turma: { select: { nome: true, situacao: true, produto: { select: { nome: true } } } },
    },
  });
  const pendentes = matriculas.filter((m) => onboardingPendente({ ...m, situacaoTurma: m.turma.situacao }));
  return {
    pendentes: pendentes.map((m) => ({
      id: m.id,
      aluno: m.aluno,
      turma: `${m.turma.produto.nome} · ${m.turma.nome}`,
      /** Desde quando espera: a data da matrícula. */
      desde: m.criadoEm,
      ...statusOnboarding(m),
    })),
    /** Matrículas ativas em turmas abertas (pendentes + realizadas). */
    total: matriculas.length,
    semTarefa: matriculas.filter((m) => precisaTarefaOnboarding({ ...m, situacaoTurma: m.turma.situacao })).length,
  };
}

/** Cria as tarefas que faltam (alunos que já estavam nas turmas abertas). Pode rodar de novo sem duplicar. */
export async function gerarOnboardingPendente(ator: UsuarioAtual): Promise<number> {
  exigirPermissaoAcademico(ator, "academico:gerenciar");
  const matriculas = await prisma.matricula.findMany({
    where: { situacao: "ativa", onboardingEm: null, turma: filtroTurmaAberta },
    orderBy: [{ turma: { nome: "asc" } }, { aluno: { nome: "asc" } }],
    select: { id: true, situacao: true, ...selecaoOnboarding, turma: { select: { situacao: true } } },
  });
  const ids = matriculas.filter((m) => precisaTarefaOnboarding({ ...m, situacaoTurma: m.turma.situacao })).map((m) => m.id);
  if (!ids.length) return 0;
  return prisma.$transaction(
    async (tx) => {
      const listaId = await garantirListaOnboarding(tx, ator.id);
      let criadas = 0;
      for (const id of ids) if (await criarTarefaOnboarding(tx, ator.id, id, listaId)) criadas++;
      await registrarAuditoria({ usuarioId: ator.id, acao: "onboarding.gerado", entidade: "Matricula", entidadeId: "lote", diff: { criadas } }, tx);
      return criadas;
    },
    { timeout: 60_000 },
  );
}
