import "server-only";
import { cache } from "react";
import type { Prisma } from "@/generated/prisma/client";
import { ErroNegocio } from "@/lib/erros";
import { ErroPermissao, temPermissao } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import type { UsuarioAtual } from "@/lib/sessao";
import { mencoesValidas } from "../regras/comentario";
import { MENSAGEM_NAO_ENCONTRADO, exigirPermissaoTarefas, exigirTarefa, filtroTarefasVisiveis, navegaEmEspacos } from "./acesso";

// Comentários da tarefa (spec 2026-12-08-tarefas-comentarios): quem vê a tarefa comenta;
// o autor edita e apaga os seus; admin/gestor também apaga qualquer um.

export const LIMITE_COMENTARIOS_CARREGADOS = 200;

export const selecaoComentario = {
  id: true,
  texto: true,
  criadoEm: true,
  editadoEm: true,
  autor: { select: { id: true, nome: true, imagem: true } },
  mencoes: { select: { usuario: { select: { id: true, nome: true } } } },
} satisfies Prisma.ComentarioTarefaSelect;

/** Quem pode ser marcado: membros do espaço, admin e gestor; professor fica de fora (não abre o painel). */
function pessoasMencionaveis(espacoId: string) {
  return prisma.usuario.findMany({
    where: {
      ativo: true,
      papel: { not: "professor" },
      OR: [{ papel: { in: ["admin", "gestor"] } }, { membroDeEspacos: { some: { espacoId } } }],
    },
    orderBy: { nome: "asc" },
    select: { id: true, nome: true },
  });
}

function exigirComentarista(ator: UsuarioAtual) {
  exigirPermissaoTarefas(ator, "tarefas:usar");
  // Professor só muda status nas tarefas dele; não abre o painel nem comenta.
  if (!navegaEmEspacos(ator)) throw new ErroPermissao("tarefas:editar");
}

async function mencionaveis(espacoId: string, texto: string, mencionados: string[], autorId: string) {
  if (!mencionados.length) return [];
  const pessoas = await pessoasMencionaveis(espacoId);
  return mencoesValidas(texto, mencionados, pessoas, autorId);
}

export async function comentar(ator: UsuarioAtual, dados: { tarefaId: string; texto: string; mencionados: string[] }) {
  exigirComentarista(ator);
  const tarefa = await exigirTarefa(ator, dados.tarefaId);
  const ids = await mencionaveis(tarefa.lista.espacoId, dados.texto, dados.mencionados, ator.id);
  return prisma.comentarioTarefa.create({
    data: {
      tarefaId: tarefa.id,
      autorId: ator.id,
      texto: dados.texto,
      mencoes: { create: ids.map((usuarioId) => ({ usuarioId })) },
    },
    select: { id: true },
  });
}

async function exigirComentario(ator: UsuarioAtual, comentarioId: string) {
  const comentario = await prisma.comentarioTarefa.findFirst({
    where: { id: comentarioId, excluidoEm: null },
    include: { mencoes: { select: { usuarioId: true } } },
  });
  if (!comentario) throw new ErroNegocio(MENSAGEM_NAO_ENCONTRADO);
  const tarefa = await exigirTarefa(ator, comentario.tarefaId);
  return { comentario, tarefa };
}

export async function editarComentario(ator: UsuarioAtual, dados: { comentarioId: string; texto: string; mencionados: string[] }) {
  exigirComentarista(ator);
  const { comentario, tarefa } = await exigirComentario(ator, dados.comentarioId);
  if (comentario.autorId !== ator.id) throw new ErroNegocio("Só quem escreveu pode editar o comentário.");
  const ids = await mencionaveis(tarefa.lista.espacoId, dados.texto, dados.mencionados, ator.id);
  const antes = new Set(comentario.mencoes.map((m) => m.usuarioId));
  await prisma.$transaction([
    prisma.comentarioTarefa.update({ where: { id: comentario.id }, data: { texto: dados.texto, editadoEm: new Date() } }),
    prisma.mencaoComentario.deleteMany({ where: { comentarioId: comentario.id, usuarioId: { notIn: ids } } }),
    prisma.mencaoComentario.createMany({ data: ids.filter((u) => !antes.has(u)).map((usuarioId) => ({ comentarioId: comentario.id, usuarioId })) }),
  ]);
}

export async function excluirComentario(ator: UsuarioAtual, comentarioId: string) {
  exigirComentarista(ator);
  const { comentario } = await exigirComentario(ator, comentarioId);
  if (comentario.autorId !== ator.id && !temPermissao(ator.papel, "tarefas:ver_todos_espacos")) {
    throw new ErroPermissao("tarefas:ver_todos_espacos");
  }
  await prisma.comentarioTarefa.update({ where: { id: comentario.id }, data: { excluidoEm: new Date() } });
}

/** Comentários da tarefa (mais antigos primeiro) e quem pode ser marcado. Só lê. */
export async function dadosComentarios(ator: UsuarioAtual, tarefaId: string, espacoId: string) {
  const [recentes, pessoas] = await Promise.all([
    prisma.comentarioTarefa.findMany({
      where: { tarefaId, excluidoEm: null },
      orderBy: { criadoEm: "desc" },
      take: LIMITE_COMENTARIOS_CARREGADOS,
      select: selecaoComentario,
    }),
    pessoasMencionaveis(espacoId),
  ]);
  return { comentarios: recentes.reverse(), mencionaveis: pessoas.filter((p) => p.id !== ator.id) };
}

/** Chamada pelo painel aberto (não na renderização, para prefetch não marcar nada). Devolve quantas marcou. */
export async function marcarMencoesTarefaLidas(ator: UsuarioAtual, tarefaId: string) {
  exigirPermissaoTarefas(ator, "tarefas:usar");
  await exigirTarefa(ator, tarefaId);
  const r = await prisma.mencaoComentario.updateMany({
    where: { usuarioId: ator.id, lidaEm: null, comentario: { tarefaId } },
    data: { lidaEm: new Date() },
  });
  return r.count;
}

const filtroMencoesVisiveis = (ator: UsuarioAtual): Prisma.MencaoComentarioWhereInput => ({
  usuarioId: ator.id,
  comentario: { excluidoEm: null, tarefa: filtroTarefasVisiveis(ator) },
});

/** Número do menu: menções ainda não lidas em tarefas que a pessoa vê. Uma consulta por requisição (os dois layouts usam). */
export const contarMencoesNaoLidas = cache(async (ator: UsuarioAtual) => {
  if (!temPermissao(ator.papel, "tarefas:usar")) return 0;
  return prisma.mencaoComentario.count({ where: { ...filtroMencoesVisiveis(ator), lidaEm: null } });
});

export async function listarMencoes(ator: UsuarioAtual) {
  exigirPermissaoTarefas(ator, "tarefas:usar");
  return prisma.mencaoComentario.findMany({
    where: filtroMencoesVisiveis(ator),
    orderBy: { comentario: { criadoEm: "desc" } },
    take: 50,
    select: {
      lidaEm: true,
      comentario: {
        select: {
          id: true,
          texto: true,
          criadoEm: true,
          autor: { select: { nome: true, imagem: true } },
          tarefa: { select: { id: true, titulo: true, lista: { select: { id: true, nome: true, espaco: { select: { nome: true, cor: true } } } } } },
        },
      },
    },
  });
}

export async function marcarMencoesLidas(ator: UsuarioAtual) {
  exigirPermissaoTarefas(ator, "tarefas:usar");
  await prisma.mencaoComentario.updateMany({ where: { usuarioId: ator.id, lidaEm: null }, data: { lidaEm: new Date() } });
}
