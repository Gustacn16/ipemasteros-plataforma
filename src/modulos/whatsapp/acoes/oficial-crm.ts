"use server";

import { revalidatePath } from "next/cache";
import { tratarErroAcao, idDaAcao, type EstadoAcao } from "@/lib/acoes";
import { exigirPermissao } from "@/lib/sessao";
import {
  adicionarTagCrm,
  apagarTagCrm,
  definirResponsavelCrm,
  detalheContatoCrm,
  moverEtapaCrm,
  removerTagCrm,
  renomearTagCrm,
  salvarNotaCrm,
  type TagCartao,
} from "../oficial/crm";
import { z } from "zod";

const PAGINA = "/whatsapp/crm";
const esquemaEtapa = z.enum([
  "nova",
  "em_atendimento",
  "resolvida",
  "sem_interesse",
  "saiu",
]);

type Detalhe = Awaited<ReturnType<typeof detalheContatoCrm>>;

export async function detalheContatoCrmAcao(
  contatoId: string,
): Promise<EstadoAcao<Detalhe>> {
  try {
    const ator = await exigirPermissao("whatsapp:oficial");
    const dados = await detalheContatoCrm(ator, idDaAcao(contatoId));
    return { ok: true, dados };
  } catch (erro) {
    return tratarErroAcao(erro);
  }
}

export async function moverEtapaCrmAcao(
  contatoId: string,
  etapa: string,
): Promise<EstadoAcao> {
  try {
    const ator = await exigirPermissao("whatsapp:oficial");
    await moverEtapaCrm(ator, idDaAcao(contatoId), esquemaEtapa.parse(etapa));
    revalidatePath(PAGINA);
    return { ok: true };
  } catch (erro) {
    return tratarErroAcao(erro);
  }
}

export async function definirResponsavelCrmAcao(
  contatoId: string,
  usuarioId: string | null,
): Promise<EstadoAcao> {
  try {
    const ator = await exigirPermissao("whatsapp:oficial");
    await definirResponsavelCrm(
      ator,
      idDaAcao(contatoId),
      usuarioId === null ? null : idDaAcao(usuarioId),
    );
    revalidatePath(PAGINA);
    return { ok: true, mensagem: "Responsável atualizado." };
  } catch (erro) {
    return tratarErroAcao(erro);
  }
}

export async function salvarNotaCrmAcao(
  contatoId: string,
  nota: string,
): Promise<EstadoAcao> {
  try {
    const ator = await exigirPermissao("whatsapp:oficial");
    await salvarNotaCrm(ator, idDaAcao(contatoId), z.string().parse(nota));
    revalidatePath(PAGINA);
    return { ok: true, mensagem: "Nota salva." };
  } catch (erro) {
    return tratarErroAcao(erro);
  }
}

export async function adicionarTagCrmAcao(
  contatoId: string,
  nome: string,
): Promise<EstadoAcao<TagCartao>> {
  try {
    const ator = await exigirPermissao("whatsapp:oficial");
    const tag = await adicionarTagCrm(
      ator,
      idDaAcao(contatoId),
      z.string().parse(nome),
    );
    revalidatePath(PAGINA);
    return { ok: true, dados: tag };
  } catch (erro) {
    return tratarErroAcao(erro);
  }
}

export async function removerTagCrmAcao(
  contatoId: string,
  tagId: string,
): Promise<EstadoAcao> {
  try {
    const ator = await exigirPermissao("whatsapp:oficial");
    await removerTagCrm(ator, idDaAcao(contatoId), idDaAcao(tagId));
    revalidatePath(PAGINA);
    return { ok: true };
  } catch (erro) {
    return tratarErroAcao(erro);
  }
}

export async function renomearTagCrmAcao(
  tagId: string,
  nome: string,
): Promise<EstadoAcao> {
  try {
    const ator = await exigirPermissao("whatsapp:oficial");
    await renomearTagCrm(ator, idDaAcao(tagId), z.string().parse(nome));
    revalidatePath(PAGINA);
    return { ok: true, mensagem: "Tag renomeada." };
  } catch (erro) {
    return tratarErroAcao(erro);
  }
}

export async function apagarTagCrmAcao(tagId: string): Promise<EstadoAcao> {
  try {
    const ator = await exigirPermissao("whatsapp:oficial");
    await apagarTagCrm(ator, idDaAcao(tagId));
    revalidatePath(PAGINA);
    return { ok: true, mensagem: "Tag apagada." };
  } catch (erro) {
    return tratarErroAcao(erro);
  }
}
