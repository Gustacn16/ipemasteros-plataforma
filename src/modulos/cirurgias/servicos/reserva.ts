import "server-only";
import { registrarAuditoria } from "@/lib/auditoria";
import { ErroNegocio } from "@/lib/erros";
import { prisma } from "@/lib/prisma";
import { diaEmSaoPaulo } from "@/modulos/tarefas/regras/prazo";
import { ehCirurgico } from "../regras/cirurgia";

// Ponte Comercial → Cirurgias. Funções internas: a permissão é conferida por quem
// chama, e tudo roda dentro da transação dele. Nada de nome ou telefone na auditoria.

export type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

const paraDia = (d: Date) => d.toISOString().slice(0, 10);

/** Datas de hoje em diante que ainda têm vaga. */
export async function datasComVaga() {
  const datas = await prisma.dataCirurgia.findMany({
    where: { dia: { gte: new Date(`${diaEmSaoPaulo(new Date())}T00:00:00Z`) } },
    orderBy: { dia: "asc" },
    select: { id: true, dia: true, descricao: true, vagas: true, _count: { select: { cirurgias: true } } },
  });
  return datas
    .map((d) => ({ id: d.id, dia: paraDia(d.dia), descricao: d.descricao, livres: d.vagas - d._count.cirurgias }))
    .filter((d) => d.livres > 0);
}
export type DataComVaga = Awaited<ReturnType<typeof datasComVaga>>[number];

/**
 * Reserva a vaga e devolve o dia. A linha da data fica travada até o fim da transação e a
 * contagem também trava, para duas reservas ao mesmo tempo não passarem do limite de vagas.
 */
export async function reservarVaga(tx: Tx, usuarioId: string, vendaId: string, dataId: string): Promise<Date> {
  const [data] = await tx.$queryRaw<{ dia: string; vagas: number }[]>`SELECT DATE_FORMAT(dia, '%Y-%m-%d') AS dia, vagas FROM datas_cirurgia WHERE id = ${dataId} FOR UPDATE`;
  if (!data) throw new ErroNegocio("Data de cirurgia não encontrada.");
  const dia = new Date(`${data.dia}T00:00:00Z`);
  if (data.dia < diaEmSaoPaulo(new Date())) throw new ErroNegocio("Essa data já passou.");
  const ocupadas = await tx.$queryRaw<{ venda_id: string }[]>`SELECT venda_id FROM cirurgias WHERE data_id = ${dataId} FOR UPDATE`;
  if (ocupadas.some((c) => c.venda_id === vendaId)) return dia;
  if (ocupadas.length >= Number(data.vagas)) throw new ErroNegocio("Essa data acabou de lotar. Escolha outra.");

  const atual = await tx.cirurgia.findUnique({ where: { vendaId }, select: { realizadaEm: true } });
  if (atual?.realizadaEm) throw new ErroNegocio("A cirurgia já foi realizada.");
  const cirurgia = await tx.cirurgia.upsert({ where: { vendaId }, create: { vendaId, dataId }, update: { dataId }, select: { id: true } });
  await registrarAuditoria(
    { usuarioId, acao: "cirurgia.agendada", entidade: "Cirurgia", entidadeId: cirurgia.id, diff: { dia: data.dia } },
    tx,
  );
  return dia;
}

/** Devolve a vaga; o checklist continua guardado. Sem reserva, não faz nada. */
export async function liberarVaga(tx: Tx, usuarioId: string, vendaId: string) {
  const cirurgia = await tx.cirurgia.findUnique({ where: { vendaId }, select: { id: true, dataId: true } });
  if (!cirurgia?.dataId) return;
  await tx.cirurgia.update({ where: { id: cirurgia.id }, data: { dataId: null } });
  await registrarAuditoria({ usuarioId, acao: "cirurgia.liberada", entidade: "Cirurgia", entidadeId: cirurgia.id }, tx);
}

/**
 * Aplica na venda a data escolhida no formulário. `undefined` = o formulário não tinha o campo
 * (não mexe). Produto que não é cirurgia nunca segura vaga. Devolve o dia reservado, se houver.
 */
export async function aplicarDataDaVenda(
  tx: Tx,
  usuarioId: string,
  v: { vendaId: string; produtoId: string; dataCirurgiaId: string | null | undefined; atualId: string | null },
): Promise<Date | null> {
  const produto = await tx.produto.findUnique({ where: { id: v.produtoId }, select: { tipo: true, nome: true } });
  if (!produto || !ehCirurgico(produto)) {
    await liberarVaga(tx, usuarioId, v.vendaId);
    return null;
  }
  if (v.dataCirurgiaId === undefined) return null;
  if (v.dataCirurgiaId === v.atualId) {
    if (!v.atualId) return null;
    return (await tx.dataCirurgia.findUnique({ where: { id: v.atualId }, select: { dia: true } }))?.dia ?? null;
  }
  const atual = await tx.cirurgia.findUnique({ where: { vendaId: v.vendaId }, select: { realizadaEm: true } });
  if (atual?.realizadaEm) throw new ErroNegocio("A cirurgia já foi realizada; a data não muda mais.");
  if (v.dataCirurgiaId) return reservarVaga(tx, usuarioId, v.vendaId, v.dataCirurgiaId);
  await liberarVaga(tx, usuarioId, v.vendaId);
  return null;
}
