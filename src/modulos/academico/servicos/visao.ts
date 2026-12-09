import "server-only";
import { prisma } from "@/lib/prisma";
import type { UsuarioAtual } from "@/lib/sessao";
import type { SituacaoMatricula, SituacaoTurma } from "../esquemas/academico";
import { contarAtivos } from "../regras/contagem";
import { exigirPermissaoAcademico } from "./acesso";

type TurmaVisao = { id: string; nome: string; situacao: SituacaoTurma; ativos: number; total: number };
type ProdutoVisao = {
  id: string;
  nome: string;
  tipo: string;
  ativos: number;
  /** Alunos distintos com alguma matrícula no produto. */
  alunos: number;
  /** Matrículas do produto por situação. */
  situacoes: Record<SituacaoMatricula, number>;
  turmas: TurmaVisao[];
};

/** Produtos com turmas, quantos alunos ativos há em cada um, e o total da base. */
export async function obterVisaoGeral(ator: UsuarioAtual) {
  exigirPermissaoAcademico(ator, "academico:ver");
  const [turmas, totalAlunos] = await Promise.all([
    prisma.turma.findMany({
      where: { excluidoEm: null, produto: { excluidoEm: null } },
      orderBy: [{ produto: { nome: "asc" } }, { ciclica: "asc" }, { nome: "asc" }],
      select: {
        id: true,
        nome: true,
        situacao: true,
        produto: { select: { id: true, nome: true, tipo: true } },
        matriculas: { select: { alunoId: true, situacao: true } },
      },
    }),
    prisma.aluno.count(),
  ]);
  const contagem = contarAtivos(
    turmas.flatMap((t) => t.matriculas.map((m) => ({ alunoId: m.alunoId, situacao: m.situacao, turmaId: t.id, produtoId: t.produto.id }))),
  );

  const produtos = new Map<string, ProdutoVisao>();
  const alunosDoProduto = new Map<string, Set<string>>();
  for (const t of turmas) {
    const alunos = alunosDoProduto.get(t.produto.id) ?? new Set<string>();
    for (const m of t.matriculas) alunos.add(m.alunoId);
    alunosDoProduto.set(t.produto.id, alunos);
    const produto = produtos.get(t.produto.id) ?? {
      ...t.produto,
      ativos: contagem.porProduto.get(t.produto.id) ?? 0,
      alunos: 0,
      situacoes: { ativa: 0, trancada: 0, concluida: 0, cancelada: 0 },
      turmas: [],
    };
    for (const m of t.matriculas) produto.situacoes[m.situacao]++;
    produto.turmas.push({ id: t.id, nome: t.nome, situacao: t.situacao, ativos: contagem.porTurma.get(t.id) ?? 0, total: t.matriculas.length });
    produto.alunos = alunos.size;
    produtos.set(t.produto.id, produto);
  }
  return {
    turmasEmAndamento: turmas.filter((t) => t.situacao === "em_andamento").length,
    ativos: contagem.total,
    totalAlunos,
    produtos: [...produtos.values()].sort((a, b) => b.ativos - a.ativos || a.nome.localeCompare(b.nome)),
  };
}

const DIAS_NOVOS = 30;

/** Para o mini relatório e os alertas: novos alunos e cadastro incompleto dos alunos ativos. */
export async function obterResumoAlunos(ator: UsuarioAtual) {
  exigirPermissaoAcademico(ator, "academico:ver");
  const ativo = { matriculas: { some: { situacao: "ativa" as const, turma: { excluidoEm: null } } } };
  const desde = new Date(Date.now() - DIAS_NOVOS * 86_400_000);
  const [novos, semTelefone, semNascimento] = await Promise.all([
    prisma.aluno.count({ where: { matriculas: { some: { criadoEm: { gte: desde }, turma: { excluidoEm: null } } } } }),
    prisma.aluno.count({ where: { ...ativo, OR: [{ telefone: null }, { telefone: "" }] } }),
    prisma.aluno.count({ where: { ...ativo, dataNascimento: null } }),
  ]);
  return { diasNovos: DIAS_NOVOS, novos, semTelefone, semNascimento };
}
