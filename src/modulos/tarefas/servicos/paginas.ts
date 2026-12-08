import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { ErroNegocio } from "@/lib/erros";
import { temPermissao } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import type { UsuarioAtual } from "@/lib/sessao";
import { ERRO_CONFLITO_PAGINA, ERRO_PAGINA_CICLO, descendentes, validarConteudoPagina } from "../regras/pagina";
import { MENSAGEM_NAO_ENCONTRADO, exigirEspaco, exigirPermissaoTarefas, filtroEspacosVisiveis, podeEditarTarefa } from "./acesso";
import { proximaOrdem } from "./ordem";

// Páginas no estilo Notion dentro de um espaço (spec 2026-12-08-tarefas-paginas).
// Criar, mover e excluir: tarefas:gerenciar_listas. Texto, título e lista do painel: quem edita tarefas.

export async function exigirPagina(ator: UsuarioAtual, paginaId: string) {
  const pagina = await prisma.paginaTarefas.findFirst({
    where: { id: paginaId, excluidoEm: null, espaco: filtroEspacosVisiveis(ator) },
  });
  if (!pagina) throw new ErroNegocio(MENSAGEM_NAO_ENCONTRADO);
  return pagina;
}

function exigirEdicao(ator: UsuarioAtual) {
  exigirPermissaoTarefas(ator, "tarefas:usar");
  if (!podeEditarTarefa(ator)) throw new ErroNegocio("Você não pode editar páginas.");
}

async function paginasDoEspaco(espacoId: string) {
  return prisma.paginaTarefas.findMany({ where: { espacoId, excluidoEm: null }, select: { id: true, paiId: true, titulo: true } });
}

async function ordemNoFim(espacoId: string, paiId: string | null) {
  const maior = await prisma.paginaTarefas.aggregate({ _max: { ordem: true }, where: { espacoId, paiId, excluidoEm: null } });
  return proximaOrdem(maior._max.ordem);
}

export async function criarPagina(ator: UsuarioAtual, dados: { espacoId: string; paiId?: string }) {
  exigirPermissaoTarefas(ator, "tarefas:gerenciar_listas");
  await exigirEspaco(ator, dados.espacoId);
  const paiId = dados.paiId ?? null;
  if (paiId) {
    const pai = await exigirPagina(ator, paiId);
    if (pai.espacoId !== dados.espacoId) throw new ErroNegocio(MENSAGEM_NAO_ENCONTRADO);
  }
  const pagina = await prisma.paginaTarefas.create({
    data: { espacoId: dados.espacoId, paiId, ordem: await ordemNoFim(dados.espacoId, paiId), criadoPorId: ator.id },
  });
  return { id: pagina.id };
}

/** Move dentro do próprio espaço: para a raiz (null) ou para baixo de outra página. As subpáginas vão junto. */
export async function moverPagina(ator: UsuarioAtual, paginaId: string, paiId: string | null) {
  exigirPermissaoTarefas(ator, "tarefas:gerenciar_listas");
  const pagina = await exigirPagina(ator, paginaId);
  if (paiId) {
    if (paiId === paginaId) throw new ErroNegocio(ERRO_PAGINA_CICLO);
    const pai = await exigirPagina(ator, paiId);
    if (pai.espacoId !== pagina.espacoId) throw new ErroNegocio(MENSAGEM_NAO_ENCONTRADO);
    if (descendentes(await paginasDoEspaco(pagina.espacoId), paginaId).includes(paiId)) throw new ErroNegocio(ERRO_PAGINA_CICLO);
  }
  if ((pagina.paiId ?? null) === paiId) return;
  await prisma.paginaTarefas.update({ where: { id: paginaId }, data: { paiId, ordem: await ordemNoFim(pagina.espacoId, paiId) } });
}

/** Exclusão suave da página e de tudo o que está abaixo dela. */
export async function excluirPagina(ator: UsuarioAtual, paginaId: string) {
  exigirPermissaoTarefas(ator, "tarefas:gerenciar_listas");
  const pagina = await exigirPagina(ator, paginaId);
  const ids = [paginaId, ...descendentes(await paginasDoEspaco(pagina.espacoId), paginaId)];
  await prisma.paginaTarefas.updateMany({ where: { id: { in: ids }, excluidoEm: null }, data: { excluidoEm: new Date() } });
}

/** Grava título e texto só se ninguém salvou depois da versão que o editor carregou. */
export async function salvarPagina(ator: UsuarioAtual, dados: { paginaId: string; versao: number; titulo: string; conteudo: unknown }) {
  exigirEdicao(ator);
  const atual = await exigirPagina(ator, dados.paginaId);
  const erro = validarConteudoPagina(dados.conteudo);
  if (erro) throw new ErroNegocio(erro);
  const r = await prisma.paginaTarefas.updateMany({
    where: { id: dados.paginaId, versao: dados.versao, excluidoEm: null },
    data: { titulo: dados.titulo, conteudo: dados.conteudo as Prisma.InputJsonValue, versao: { increment: 1 } },
  });
  if (r.count === 0) throw new ErroNegocio(ERRO_CONFLITO_PAGINA);
  return { versao: dados.versao + 1, tituloMudou: atual.titulo !== dados.titulo };
}

/** Lista mostrada no painel (vale para todos); precisa ser do mesmo espaço. Não mexe na versão do texto. */
export async function definirListaPainel(ator: UsuarioAtual, paginaId: string, listaId: string | null) {
  exigirEdicao(ator);
  const pagina = await exigirPagina(ator, paginaId);
  if (listaId) {
    const lista = await prisma.lista.findFirst({ where: { id: listaId, espacoId: pagina.espacoId, excluidoEm: null } });
    if (!lista) throw new ErroNegocio(MENSAGEM_NAO_ENCONTRADO);
  }
  await prisma.paginaTarefas.update({ where: { id: paginaId }, data: { listaId } });
}

/** Tudo o que a tela da página precisa: texto, caminho, subpáginas e listas do espaço para o painel. */
export async function obterPagina(ator: UsuarioAtual, paginaId: string) {
  exigirPermissaoTarefas(ator, "tarefas:usar");
  const pagina = await exigirPagina(ator, paginaId);
  const [todas, listas, espaco] = await Promise.all([
    prisma.paginaTarefas.findMany({
      where: { espacoId: pagina.espacoId, excluidoEm: null },
      orderBy: [{ ordem: "asc" }, { titulo: "asc" }],
      select: { id: true, paiId: true, titulo: true },
    }),
    prisma.lista.findMany({
      where: { espacoId: pagina.espacoId, excluidoEm: null },
      orderBy: [{ ordem: "asc" }, { nome: "asc" }],
      select: { id: true, nome: true },
    }),
    prisma.espaco.findUniqueOrThrow({ where: { id: pagina.espacoId }, select: { id: true, nome: true } }),
  ]);
  const porId = new Map(todas.map((p) => [p.id, p]));
  const caminho: { id: string; titulo: string }[] = [];
  for (let atual = pagina.paiId ? porId.get(pagina.paiId) : undefined; atual && caminho.length < 50; atual = atual.paiId ? porId.get(atual.paiId) : undefined) {
    caminho.unshift({ id: atual.id, titulo: atual.titulo });
  }
  const listaValida = listas.some((l) => l.id === pagina.listaId) ? pagina.listaId : null;
  return {
    pagina: { id: pagina.id, titulo: pagina.titulo, conteudo: pagina.conteudo, versao: pagina.versao, listaId: listaValida, espacoId: pagina.espacoId },
    espaco,
    caminho,
    subpaginas: todas.filter((p) => p.paiId === pagina.id).map((p) => ({ id: p.id, titulo: p.titulo })),
    paginasDoEspaco: todas,
    listas,
    podeEditar: podeEditarTarefa(ator),
    podeGerenciar: temPermissao(ator.papel, "tarefas:gerenciar_listas"),
  };
}
export type DadosPagina = Awaited<ReturnType<typeof obterPagina>>;
