import "server-only";
import { prisma } from "@/lib/prisma";
import { telefoneOficial } from "./regras";

const LOTE = 500;

type Candidato = { telefone: string; nome: string; origem: "aluno" | "venda"; alunoId: string | null };

function emLotes<T>(itens: T[]): T[][] {
  const lotes: T[][] = [];
  for (let i = 0; i < itens.length; i += LOTE) lotes.push(itens.slice(i, i + LOTE));
  return lotes;
}

/**
 * Cria e atualiza `ContatoOficial` a partir de alunos (`Aluno.telefone`) e compradores (`Venda.whatsappCliente`).
 * Aluno vence venda; quem já é aluno não perde a origem. Nunca mexe em descadastro nem em consentimento.
 */
export async function sincronizarContatos(): Promise<{ criados: number; atualizados: number }> {
  const [alunos, vendas] = await Promise.all([
    prisma.aluno.findMany({ where: { telefone: { not: null } }, select: { id: true, nome: true, telefone: true }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }] }),
    prisma.venda.findMany({ where: { excluidoEm: null, whatsappCliente: { not: null } }, select: { nomeCliente: true, whatsappCliente: true }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }] }),
  ]);

  const candidatos = new Map<string, Candidato>();
  for (const a of alunos) {
    const telefone = telefoneOficial(a.telefone);
    if (telefone && !candidatos.has(telefone)) candidatos.set(telefone, { telefone, nome: a.nome, origem: "aluno", alunoId: a.id });
  }
  for (const v of vendas) {
    const telefone = telefoneOficial(v.whatsappCliente);
    if (telefone && !candidatos.has(telefone)) candidatos.set(telefone, { telefone, nome: v.nomeCliente, origem: "venda", alunoId: null });
  }

  const existentes = new Map<string, { id: string; nome: string; origem: string; alunoId: string | null }>();
  for (const lote of emLotes([...candidatos.keys()])) {
    const linhas = await prisma.contatoOficial.findMany({ where: { telefone: { in: lote } } });
    for (const c of linhas) existentes.set(c.telefone, c);
  }

  const novos: { telefone: string; nome: string; origem: "aluno" | "venda"; alunoId: string | null }[] = [];
  const mudancas: { id: string; data: { origem: "aluno"; alunoId: string | null; nome: string } }[] = [];
  for (const c of candidatos.values()) {
    const atual = existentes.get(c.telefone);
    if (!atual) {
      novos.push({ telefone: c.telefone, nome: c.nome.slice(0, 150), origem: c.origem, alunoId: c.alunoId });
    } else if (c.origem === "aluno" && (atual.origem !== "aluno" || atual.alunoId !== c.alunoId || atual.nome !== c.nome.slice(0, 150))) {
      mudancas.push({ id: atual.id, data: { origem: "aluno", alunoId: c.alunoId, nome: c.nome.slice(0, 150) } });
    }
  }

  for (const lote of emLotes(novos)) {
    await prisma.contatoOficial.createMany({ data: lote, skipDuplicates: true });
  }
  for (const m of mudancas) await prisma.contatoOficial.update({ where: { id: m.id }, data: m.data });
  return { criados: novos.length, atualizados: mudancas.length };
}
