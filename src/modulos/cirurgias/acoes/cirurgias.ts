"use server";

import { revalidatePath } from "next/cache";
import { booleanoDaAcao, dadosDoFormulario, idDaAcao, tratarErroAcao, type EstadoAcao } from "@/lib/acoes";
import type { Permissao } from "@/lib/permissoes";
import { exigirPermissao, type UsuarioAtual } from "@/lib/sessao";
import { esquemaDataCirurgia, esquemaPasso, esquemaValorRecebido } from "../esquemas/cirurgia";
import { definirData, excluirData, marcarPasso, marcarRealizada, salvarData, salvarRecebido } from "../servicos/cirurgias";

async function executar(permissao: Permissao, mensagem: string | undefined, fazer: (ator: UsuarioAtual) => Promise<void>): Promise<EstadoAcao> {
  try {
    await fazer(await exigirPermissao(permissao));
    revalidatePath("/cirurgias");
    revalidatePath("/comercial", "layout");
    return { ok: true, mensagem };
  } catch (erro) {
    return tratarErroAcao(erro);
  }
}

/** `dataId` nulo libera a vaga. */
export async function definirDataAcao(vendaId: string, dataId: string | null): Promise<EstadoAcao> {
  return executar("cirurgias:gerenciar", dataId ? "Vaga reservada." : "Vaga liberada.", (ator) =>
    definirData(ator, idDaAcao(vendaId), dataId === null ? null : idDaAcao(dataId)),
  );
}

export async function marcarPassoAcao(vendaId: string, passo: string, feito: boolean): Promise<EstadoAcao> {
  return executar("cirurgias:gerenciar", undefined, (ator) => marcarPasso(ator, idDaAcao(vendaId), esquemaPasso.parse(passo), booleanoDaAcao(feito)));
}

export async function marcarRealizadaAcao(vendaId: string, realizada: boolean): Promise<EstadoAcao> {
  return executar("cirurgias:gerenciar", realizada ? "Cirurgia marcada como realizada." : "Cirurgia reaberta.", (ator) =>
    marcarRealizada(ator, idDaAcao(vendaId), booleanoDaAcao(realizada)),
  );
}

export async function salvarRecebidoAcao(vendaId: string, valor: string): Promise<EstadoAcao> {
  const lido = esquemaValorRecebido.safeParse(valor);
  if (!lido.success) return { ok: false, mensagem: "Valor inválido." };
  return executar("cirurgias:gerenciar", "Valor recebido atualizado.", (ator) => salvarRecebido(ator, idDaAcao(vendaId), lido.data));
}

export async function salvarDataAcao(_: EstadoAcao, formData: FormData): Promise<EstadoAcao> {
  const { id, ...campos } = dadosDoFormulario(formData);
  return executar("cirurgias:gerenciar_datas", id ? "Data atualizada." : "Data criada.", (ator) =>
    salvarData(ator, id || null, esquemaDataCirurgia.parse(campos)),
  );
}

export async function excluirDataAcao(id: string): Promise<EstadoAcao> {
  return executar("cirurgias:gerenciar_datas", "Data excluída.", (ator) => excluirData(ator, idDaAcao(id)));
}
