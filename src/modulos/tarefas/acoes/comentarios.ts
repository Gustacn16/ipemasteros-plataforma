"use server";

import { revalidatePath } from "next/cache";
import { idDaAcao, tratarErroAcao, type EstadoAcao } from "@/lib/acoes";
import { exigirPermissao } from "@/lib/sessao";
import { esquemaEditarComentario, esquemaNovoComentario } from "../esquemas/comentario";
import { comentar, editarComentario, excluirComentario, marcarMencoesLidas, marcarMencoesTarefaLidas } from "../servicos/comentarios";

// O menu principal mostra o número de menções, então revalida o layout inteiro.
const revalidar = () => revalidatePath("/", "layout");

async function executar(fn: (ator: Awaited<ReturnType<typeof exigirPermissao>>) => Promise<unknown>, mensagem?: string): Promise<EstadoAcao> {
  try {
    const ator = await exigirPermissao("tarefas:usar");
    await fn(ator);
    revalidar();
    return { ok: true, mensagem };
  } catch (erro) {
    return tratarErroAcao(erro);
  }
}

export async function comentarAcao(dados: { tarefaId: string; texto: string; mencionados: string[] }) {
  return executar((ator) => comentar(ator, esquemaNovoComentario.parse(dados)));
}

export async function editarComentarioAcao(dados: { comentarioId: string; texto: string; mencionados: string[] }) {
  return executar((ator) => editarComentario(ator, esquemaEditarComentario.parse(dados)));
}

export async function excluirComentarioAcao(comentarioId: string) {
  return executar((ator) => excluirComentario(ator, idDaAcao(comentarioId)), "Comentário apagado.");
}

/** Ao abrir o painel: marca as menções da tarefa e só revalida se havia alguma (atualiza o número do menu). */
export async function marcarMencoesTarefaLidasAcao(tarefaId: string): Promise<EstadoAcao<{ marcadas: number }>> {
  try {
    const ator = await exigirPermissao("tarefas:usar");
    const marcadas = await marcarMencoesTarefaLidas(ator, idDaAcao(tarefaId));
    if (marcadas > 0) revalidar();
    return { ok: true, dados: { marcadas } };
  } catch (erro) {
    return tratarErroAcao(erro);
  }
}

export async function marcarMencoesLidasAcao() {
  return executar((ator) => marcarMencoesLidas(ator));
}
