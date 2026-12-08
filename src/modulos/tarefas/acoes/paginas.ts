"use server";

import { revalidatePath } from "next/cache";
import { tratarErroAcao, type EstadoAcao } from "@/lib/acoes";
import { exigirPermissao } from "@/lib/sessao";
import { esquemaListaPainel, esquemaMoverPagina, esquemaNovaPagina, esquemaSalvarPagina } from "../esquemas/pagina";
import { criarPagina, definirListaPainel, excluirPagina, moverPagina, salvarPagina } from "../servicos/paginas";

// A barra lateral mostra a árvore de páginas em todas as telas de Tarefas.
const revalidarTudo = () => revalidatePath("/", "layout");

export async function criarPaginaAcao(dados: { espacoId: string; paiId?: string }): Promise<EstadoAcao<{ id: string }>> {
  try {
    const ator = await exigirPermissao("tarefas:gerenciar_listas");
    const pagina = await criarPagina(ator, esquemaNovaPagina.parse(dados));
    revalidarTudo();
    return { ok: true, dados: { id: pagina.id } };
  } catch (erro) {
    return tratarErroAcao(erro);
  }
}

export async function moverPaginaAcao(paginaId: string, paiId: string | null): Promise<EstadoAcao> {
  try {
    const ator = await exigirPermissao("tarefas:gerenciar_listas");
    const dados = esquemaMoverPagina.parse({ paginaId, paiId });
    await moverPagina(ator, dados.paginaId, dados.paiId);
    revalidarTudo();
    return { ok: true, mensagem: "Página movida." };
  } catch (erro) {
    return tratarErroAcao(erro);
  }
}

export async function excluirPaginaAcao(paginaId: string): Promise<EstadoAcao> {
  try {
    const ator = await exigirPermissao("tarefas:gerenciar_listas");
    await excluirPagina(ator, paginaId);
    revalidarTudo();
    return { ok: true, mensagem: "Página excluída." };
  } catch (erro) {
    return tratarErroAcao(erro);
  }
}

/**
 * Chamada pelo autosave. Sempre invalida a própria página: sem isso o botão Voltar do navegador
 * mostra a cópia de antes do salvamento (o texto parece perdido). Título novo revalida também o menu.
 */
export async function salvarPaginaAcao(dados: unknown): Promise<EstadoAcao<{ versao: number }>> {
  try {
    const ator = await exigirPermissao("tarefas:usar");
    const d = esquemaSalvarPagina.parse(dados);
    const r = await salvarPagina(ator, d);
    if (r.tituloMudou) revalidarTudo();
    else revalidatePath(`/tarefas/paginas/${d.paginaId}`);
    return { ok: true, dados: { versao: r.versao } };
  } catch (erro) {
    return tratarErroAcao(erro);
  }
}

export async function definirListaPainelAcao(paginaId: string, listaId: string | null): Promise<EstadoAcao> {
  try {
    const ator = await exigirPermissao("tarefas:usar");
    const dados = esquemaListaPainel.parse({ paginaId, listaId });
    await definirListaPainel(ator, dados.paginaId, dados.listaId);
    revalidatePath(`/tarefas/paginas/${dados.paginaId}`);
    return { ok: true };
  } catch (erro) {
    return tratarErroAcao(erro);
  }
}
