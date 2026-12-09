"use server";

import { revalidatePath } from "next/cache";
import { tratarErroAcao, type EstadoAcao } from "@/lib/acoes";
import { exigirPermissao } from "@/lib/sessao";
import { ligarWebhook, salvarAjustesOficial } from "../oficial/ajustes";

const PAGINA = "/whatsapp/configuracoes";

export async function salvarAjustesOficialAcao(dados: unknown): Promise<EstadoAcao> {
  try {
    const ator = await exigirPermissao("whatsapp:oficial");
    await salvarAjustesOficial(ator, dados);
    revalidatePath(PAGINA);
    return { ok: true, mensagem: "Ajustes da API oficial salvos." };
  } catch (erro) {
    return tratarErroAcao(erro);
  }
}

export async function ligarWebhookAcao(): Promise<EstadoAcao> {
  try {
    const ator = await exigirPermissao("whatsapp:oficial");
    await ligarWebhook(ator);
    revalidatePath(PAGINA);
    return { ok: true, mensagem: "Avisos da Meta ligados." };
  } catch (erro) {
    return tratarErroAcao(erro);
  }
}
