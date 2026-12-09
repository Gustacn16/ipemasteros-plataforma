"use server";

import { revalidatePath } from "next/cache";
import { tratarErroAcao, idDaAcao, type EstadoAcao } from "@/lib/acoes";
import { exigirPermissao } from "@/lib/sessao";
import { enviarParaAprovacao, salvarModelo, sincronizarModelosComo } from "../oficial/modelos";

const PAGINA = "/whatsapp/modelos";

export async function salvarModeloAcao(dados: unknown): Promise<EstadoAcao<{ id: string }>> {
  try {
    const ator = await exigirPermissao("whatsapp:oficial");
    const salvo = await salvarModelo(ator, dados);
    revalidatePath(PAGINA);
    return { ok: true, mensagem: "Modelo salvo.", dados: salvo };
  } catch (erro) {
    return tratarErroAcao(erro);
  }
}

export async function enviarModeloAcao(id: string): Promise<EstadoAcao> {
  try {
    const ator = await exigirPermissao("whatsapp:oficial");
    await enviarParaAprovacao(ator, idDaAcao(id));
    revalidatePath(PAGINA);
    return { ok: true, mensagem: "Modelo enviado para aprovação da Meta." };
  } catch (erro) {
    return tratarErroAcao(erro);
  }
}

export async function sincronizarModelosAcao(): Promise<EstadoAcao<{ atualizados: number }>> {
  try {
    const ator = await exigirPermissao("whatsapp:oficial");
    const r = await sincronizarModelosComo(ator, new Date());
    revalidatePath(PAGINA);
    return { ok: true, mensagem: `${r.atualizados} modelo(s) atualizado(s).`, dados: r };
  } catch (erro) {
    return tratarErroAcao(erro);
  }
}
