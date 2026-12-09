"use server";

import { revalidatePath } from "next/cache";
import { tratarErroAcao, idDaAcao, type EstadoAcao } from "@/lib/acoes";
import { exigirPermissao } from "@/lib/sessao";
import { aprovarDisparo, cancelarDisparo, previaDisparo, reenviarFalhas, salvarDisparo } from "../oficial/disparos";

const PAGINA = "/whatsapp/disparos";

export async function previaDisparoAcao(dados: unknown): Promise<EstadoAcao<Awaited<ReturnType<typeof previaDisparo>>>> {
  try {
    const ator = await exigirPermissao("whatsapp:oficial");
    const previa = await previaDisparo(ator, dados as Parameters<typeof previaDisparo>[1]);
    return { ok: true, mensagem: "Prévia calculada.", dados: previa };
  } catch (erro) {
    return tratarErroAcao(erro);
  }
}

export async function salvarDisparoAcao(dados: unknown): Promise<EstadoAcao<{ id: string }>> {
  try {
    const ator = await exigirPermissao("whatsapp:oficial");
    const salvo = await salvarDisparo(ator, dados);
    revalidatePath(PAGINA);
    return { ok: true, mensagem: "Disparo salvo.", dados: salvo };
  } catch (erro) {
    return tratarErroAcao(erro);
  }
}

export async function aprovarDisparoAcao(id: string): Promise<EstadoAcao> {
  try {
    const ator = await exigirPermissao("whatsapp:oficial");
    await aprovarDisparo(ator, idDaAcao(id));
    revalidatePath(PAGINA);
    return { ok: true, mensagem: "Disparo aprovado." };
  } catch (erro) {
    return tratarErroAcao(erro);
  }
}

export async function cancelarDisparoAcao(id: string): Promise<EstadoAcao> {
  try {
    const ator = await exigirPermissao("whatsapp:oficial");
    await cancelarDisparo(ator, idDaAcao(id));
    revalidatePath(PAGINA);
    return { ok: true, mensagem: "Disparo cancelado." };
  } catch (erro) {
    return tratarErroAcao(erro);
  }
}

export async function reenviarFalhasAcao(id: string): Promise<EstadoAcao<{ reenviados: number }>> {
  try {
    const ator = await exigirPermissao("whatsapp:oficial");
    const reenviados = await reenviarFalhas(ator, idDaAcao(id));
    revalidatePath(PAGINA);
    return { ok: true, mensagem: `${reenviados} envio(s) voltaram para a fila.`, dados: { reenviados } };
  } catch (erro) {
    return tratarErroAcao(erro);
  }
}
