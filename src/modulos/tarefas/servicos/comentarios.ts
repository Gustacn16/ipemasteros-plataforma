import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { ErroNegocio } from "@/lib/erros";
import { ErroPermissao, temPermissao } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import type { UsuarioAtual } from "@/lib/sessao";
import { mencoesValidas } from "../regras/comentario";
import { MENSAGEM_NAO_ENCONTRADO, exigirPermissaoTarefas, exigirTarefa, filtroTarefasVisiveis, usuariosAtribuiveis } from "./acesso";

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

async function mencionaveis(tarefaId: string, espacoId: string, texto: string, mencionados: string[], autorId: string) {
  if (!mencionados.length) return [];
  const pessoas = await usuariosAtribuiveis(espacoId);
  return mencoesValidas(texto, mencionados, pessoas, autorId);
}

export async function comentar(ator: UsuarioAtual, dados: { tarefaId: string; texto: string; mencionados: string[] }) {
  exigirPermissaoTarefas(ator, "tarefas:usar");
  const tarefa = await exigirTarefa(ator, dados.tarefaId);
  const ids = await mencionaveis(tarefa.id, tarefa.lista.espacoId, dados.texto, dados.mencionados, ator.id);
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
  exigirPermissaoTarefas(ator, "tarefas:usar");
  const { comentario, tarefa } = await exigirComentario(ator, dados.comentarioId);
  if (comentario.autorId !== ator.id) throw new ErroNegocio("Só quem escreveu pode editar o comentário.");
  const ids = await mencionaveis(tarefa.id, tarefa.lista.espacoId, dados.texto, dados.mencionados, ator.id);
  const antes = new Set(comentario.mencoes.map((m) => m.usuarioId));
  await prisma.$transaction([
    prisma.comentarioTarefa.update({ where: { id: comentario.id }, data: { texto: dados.texto, editadoEm: new Date() } }),
    prisma.mencaoComentario.deleteMany({ where: { comentarioId: comentario.id, usuarioId: { notIn: ids } } }),
    prisma.mencaoComentario.createMany({ data: ids.filter((u) => !antes.has(u)).map((usuarioId) => ({ comentarioId: comentario.id, usuarioId })) }),
  ]);
}

export async function excluirComentario(ator: UsuarioAtual, comentarioId: string) {
  exigirPermissaoTarefas(ator, "tarefas:usar");
  const { comentario } = await exigirComentario(ator, comentarioId);
  if (comentario.autorId !== ator.id && !temPermissao(ator.papel, "tarefas:ver_todos_espacos")) {
    throw new ErroPermissao("tarefas:ver_todos_espacos");
  }
  await prisma.comentarioTarefa.update({ where: { id: comentario.id }, data: { excluidoEm: new Date() } });
}

/** Comentários da tarefa (mais antigos primeiro) e quem pode ser marcado; marca como lidas as menções de quem abriu. */
export async function dadosComentarios(ator: UsuarioAtual, tarefaId: string, espacoId: string) {
  const [recentes, pessoas, lidas] = await Promise.all([
    prisma.comentarioTarefa.findMany({
      where: { tarefaId, excluidoEm: null },
      orderBy: { criadoEm: "desc" },
      take: LIMITE_COMENTARIOS_CARREGADOS,
      select: selecaoComentario,
    }),
    usuariosAtribuiveis(espacoId),
    prisma.mencaoComentario.updateMany({
      where: { usuarioId: ator.id, lidaEm: null, comentario: { tarefaId } },
      data: { lidaEm: new Date() },
    }),
  ]);
  return { comentarios: recentes.reverse(), mencionaveis: pessoas.filter((p) => p.id !== ator.id), mencoesLidasAgora: lidas.count };
}

const filtroMencoesVisiveis = (ator: UsuarioAtual): Prisma.MencaoComentarioWhereInput => ({
  usuarioId: ator.id,
  comentario: { excluidoEm: null, tarefa: filtroTarefasVisiveis(ator) },
});

/** Número do menu: menções ainda não lidas em tarefas que a pessoa vê. */
export function contarMencoesNaoLidas(ator: UsuarioAtual) {
  if (!temPermissao(ator.papel, "tarefas:usar")) return Promise.resolve(0);
  return prisma.mencaoComentario.count({ where: { ...filtroMencoesVisiveis(ator), lidaEm: null } });
}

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
