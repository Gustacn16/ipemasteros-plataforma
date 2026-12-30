import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { registrarAuditoria } from "@/lib/auditoria";
import { ErroNegocio } from "@/lib/erros";
import { ErroPermissao, temPermissao, type Permissao } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import type { UsuarioAtual } from "@/lib/sessao";
import { diaEmSaoPaulo } from "@/modulos/tarefas/regras/prazo";
import type { DadosDataCirurgia } from "../esquemas/cirurgia";
import { diasAte, ehCirurgico, faltaPagar, pendencias, situacaoDoPaciente, type Checklist, type Passo } from "../regras/cirurgia";
import { liberarVaga, reservarVaga, type Tx } from "./reserva";

const NAO_ENCONTRADO = "Não encontrado.";
const paraData = (dia: string) => new Date(`${dia}T00:00:00Z`);
const paraDia = (d: Date) => d.toISOString().slice(0, 10);

function exigir(ator: UsuarioAtual, permissao: Permissao) {
  if (!temPermissao(ator.papel, permissao)) throw new ErroPermissao(permissao);
}

/**
 * Vendas de paciente modelo; quais são cirurgia quem decide é `ehCirurgico`, já em memória.
 * Nada de `contains` aqui: o LIKE do Prisma dá erro no banco da Hostinger.
 */
const VENDA_DE_PACIENTE = {
  excluidoEm: null,
  produto: { tipo: "paciente_modelo" },
} satisfies Prisma.VendaWhereInput;

/** Valores da venda: a mesma regra do Comercial (quem não vê a equipe só vê os das próprias vendas). */
const veValor = (ator: UsuarioAtual, vendedorId: string) => temPermissao(ator.papel, "comercial:ver_equipe") || vendedorId === ator.id;

/** Tudo da tela: datas com vagas e pacientes (as vendas de transplante). */
export async function painelCirurgias(ator: UsuarioAtual) {
  exigir(ator, "cirurgias:ver");
  const hoje = diaEmSaoPaulo(new Date());
  const [vendasDePaciente, datas] = await Promise.all([
    prisma.venda.findMany({
      where: VENDA_DE_PACIENTE,
      orderBy: { dataVenda: "desc" },
      select: {
        id: true,
        nomeCliente: true,
        whatsappCliente: true,
        vendedorId: true,
        dataVenda: true,
        dataEntrega: true,
        entrada: true,
        valorTotal: true,
        produto: { select: { nome: true, tipo: true } },
        cirurgia: { include: { data: { select: { dia: true } } } },
      },
    }),
    prisma.dataCirurgia.findMany({
      orderBy: { dia: "asc" },
      select: { id: true, dia: true, descricao: true, vagas: true, _count: { select: { cirurgias: true } } },
    }),
  ]);

  const pacientes = vendasDePaciente.filter((v) => ehCirurgico(v.produto)).map((v) => {
    const c = v.cirurgia;
    const checklist: Checklist = {
      entradaPaga: c?.entradaPaga ?? Number(v.entrada) > 0,
      contratoAssinado: c?.contratoAssinado ?? false,
      examesSangue: c?.examesSangue ?? false,
      riscoCirurgico: c?.riscoCirurgico ?? false,
      consultaPresencial: c?.consultaPresencial ?? false,
      lancadoAmigo: c?.lancadoAmigo ?? false,
    };
    const dia = c?.data ? paraDia(c.data.dia) : null;
    const realizada = Boolean(c?.realizadaEm);
    const total = v.valorTotal.toFixed(2);
    const recebido = (c?.valorRecebido ?? v.entrada).toFixed(2);
    return {
      vendaId: v.id,
      nome: v.nomeCliente,
      whatsapp: v.whatsappCliente,
      tipo: v.produto.nome,
      dataId: c?.dataId ?? null,
      dia,
      dias: dia ? diasAte(dia, hoje) : null,
      dataVenda: paraDia(v.dataVenda),
      /** Data de entrega anotada na venda, para quem ainda não tem data reservada. */
      previsao: !dia && v.dataEntrega ? paraDia(v.dataEntrega) : null,
      checklist,
      pendencias: pendencias(checklist),
      situacao: situacaoDoPaciente({ checklist, dia, realizada }, hoje),
      valores: veValor(ator, v.vendedorId) ? { total, recebido, falta: faltaPagar(total, recebido) } : null,
    };
  });
  // Primeiro quem opera antes; sem data no fim, da venda mais nova para a mais antiga.
  pacientes.sort((a, b) => (a.dia ?? "9999").localeCompare(b.dia ?? "9999"));

  return {
    hoje,
    pacientes,
    datas: datas.map((d) => ({
      id: d.id,
      dia: paraDia(d.dia),
      descricao: d.descricao,
      vagas: d.vagas,
      livres: Math.max(0, d.vagas - d._count.cirurgias),
    })),
  };
}
export type PainelCirurgias = Awaited<ReturnType<typeof painelCirurgias>>;
export type Paciente = PainelCirurgias["pacientes"][number];
export type DataNaTela = PainelCirurgias["datas"][number];

/** Datas de cirurgia para a Agenda: só vagas, sem nome de paciente. */
export async function datasParaAgenda(ator: UsuarioAtual, { de, ate }: { de: string; ate: string }) {
  if (!temPermissao(ator.papel, "cirurgias:ver")) return [];
  const datas = await prisma.dataCirurgia.findMany({
    where: { dia: { gte: paraData(de), lte: paraData(ate) } },
    orderBy: { dia: "asc" },
    select: { id: true, dia: true, descricao: true, vagas: true, _count: { select: { cirurgias: true } } },
  });
  return datas.map((d) => ({ id: d.id, dia: paraDia(d.dia), descricao: d.descricao, vagas: d.vagas, ocupadas: d._count.cirurgias }));
}
export type DataNaAgenda = Awaited<ReturnType<typeof datasParaAgenda>>[number];

async function exigirVenda(tx: Tx, vendaId: string) {
  const venda = await tx.venda.findFirst({ where: { ...VENDA_DE_PACIENTE, id: vendaId }, select: { id: true, vendedorId: true, produto: { select: { nome: true, tipo: true } } } });
  if (!venda || !ehCirurgico(venda.produto)) throw new ErroNegocio(NAO_ENCONTRADO);
  return venda;
}

/** Reserva, troca ou (com `null`) libera a data. A data de entrega da venda acompanha. */
export async function definirData(ator: UsuarioAtual, vendaId: string, dataId: string | null) {
  exigir(ator, "cirurgias:gerenciar");
  await prisma.$transaction(async (tx) => {
    await exigirVenda(tx, vendaId);
    if (!dataId) {
      const c = await tx.cirurgia.findUnique({ where: { vendaId }, select: { realizadaEm: true } });
      if (c?.realizadaEm) throw new ErroNegocio("A cirurgia já foi realizada.");
      await liberarVaga(tx, ator.id, vendaId);
      await tx.venda.update({ where: { id: vendaId }, data: { dataEntrega: null } });
      return;
    }
    const dia = await reservarVaga(tx, ator.id, vendaId, dataId);
    await tx.venda.update({ where: { id: vendaId }, data: { dataEntrega: dia } });
  });
}

/** Grava campos do preparo, criando o registro se for o primeiro. Auditoria só com os nomes dos campos. */
async function gravar(tx: Tx, ator: UsuarioAtual, vendaId: string, campos: Omit<Prisma.CirurgiaUncheckedUpdateInput, "vendaId" | "dataId">, diff: Prisma.InputJsonValue) {
  await tx.cirurgia.upsert({ where: { vendaId }, create: { vendaId }, update: {} });
  const c = await tx.cirurgia.update({ where: { vendaId }, data: campos, select: { id: true } });
  await registrarAuditoria({ usuarioId: ator.id, acao: "cirurgia.editada", entidade: "Cirurgia", entidadeId: c.id, diff }, tx);
}

export async function marcarPasso(ator: UsuarioAtual, vendaId: string, passo: Passo, feito: boolean) {
  exigir(ator, "cirurgias:gerenciar");
  await prisma.$transaction(async (tx) => {
    await exigirVenda(tx, vendaId);
    await gravar(tx, ator, vendaId, { [passo]: feito }, { campos: [passo], feito });
  });
}

export async function marcarRealizada(ator: UsuarioAtual, vendaId: string, realizada: boolean) {
  exigir(ator, "cirurgias:gerenciar");
  await prisma.$transaction(async (tx) => {
    await exigirVenda(tx, vendaId);
    if (realizada) {
      const c = await tx.cirurgia.findUnique({ where: { vendaId }, select: { data: { select: { dia: true } } } });
      if (c?.data && paraDia(c.data.dia) > diaEmSaoPaulo(new Date())) throw new ErroNegocio("A data da cirurgia ainda não chegou.");
    }
    await gravar(tx, ator, vendaId, { realizadaEm: realizada ? new Date() : null }, { campos: ["realizadaEm"], feito: realizada });
  });
}

export async function salvarRecebido(ator: UsuarioAtual, vendaId: string, valor: string) {
  exigir(ator, "cirurgias:gerenciar");
  await prisma.$transaction(async (tx) => {
    const venda = await exigirVenda(tx, vendaId);
    if (!veValor(ator, venda.vendedorId)) throw new ErroPermissao("comercial:ver_equipe");
    await gravar(tx, ator, vendaId, { valorRecebido: valor }, { campos: ["valorRecebido"] });
  });
}

/** Cria a data (sem `id`) ou edita. As vagas nunca ficam abaixo das já reservadas. */
export async function salvarData(ator: UsuarioAtual, id: string | null, dados: DadosDataCirurgia) {
  exigir(ator, "cirurgias:gerenciar_datas");
  const dia = paraData(dados.dia);
  await prisma.$transaction(async (tx) => {
    const mesmoDia = await tx.dataCirurgia.findUnique({ where: { dia }, select: { id: true } });
    if (mesmoDia && mesmoDia.id !== id) throw new ErroNegocio("Já existe uma data de cirurgia nesse dia.");
    if (!id) {
      const nova = await tx.dataCirurgia.create({ data: { ...dados, dia }, select: { id: true } });
      await registrarAuditoria({ usuarioId: ator.id, acao: "cirurgia.data_criada", entidade: "DataCirurgia", entidadeId: nova.id, diff: dados }, tx);
      return;
    }
    const [travada] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM datas_cirurgia WHERE id = ${id} FOR UPDATE`;
    if (!travada) throw new ErroNegocio(NAO_ENCONTRADO);
    const reservadas = await tx.$queryRaw<{ venda_id: string }[]>`SELECT venda_id FROM cirurgias WHERE data_id = ${id} FOR UPDATE`;
    if (reservadas.length > dados.vagas) throw new ErroNegocio(`Já há ${reservadas.length} pacientes nessa data. Troque a data deles antes de diminuir as vagas.`);
    await tx.dataCirurgia.update({ where: { id }, data: { ...dados, dia } });
    // A data de entrega das vendas acompanha a mudança do dia.
    await tx.venda.updateMany({ where: { id: { in: reservadas.map((r) => r.venda_id) } }, data: { dataEntrega: dia } });
    await registrarAuditoria({ usuarioId: ator.id, acao: "cirurgia.data_editada", entidade: "DataCirurgia", entidadeId: id, diff: dados }, tx);
  });
}

/** Só apaga data sem nenhum paciente. */
export async function excluirData(ator: UsuarioAtual, id: string) {
  exigir(ator, "cirurgias:gerenciar_datas");
  await prisma.$transaction(async (tx) => {
    const [travada] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM datas_cirurgia WHERE id = ${id} FOR UPDATE`;
    if (!travada) throw new ErroNegocio(NAO_ENCONTRADO);
    if ((await tx.cirurgia.count({ where: { dataId: id } })) > 0) throw new ErroNegocio("Essa data tem pacientes. Troque a data deles antes de excluir.");
    await tx.dataCirurgia.delete({ where: { id } });
    await registrarAuditoria({ usuarioId: ator.id, acao: "cirurgia.data_excluida", entidade: "DataCirurgia", entidadeId: id }, tx);
  });
}
