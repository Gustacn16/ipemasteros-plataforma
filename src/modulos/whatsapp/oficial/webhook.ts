import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { Prisma, type EtapaCrm, type SituacaoEnvioOficial, type SituacaoModeloOficial } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { LIMITE_PADRAO_MICRO_USD, MODELO_PADRAO } from "../servicos/configuracao";
import { traduzirErroOficial } from "./cliente";
import { ehDescadastro, proximaEtapaCrm, proximaSituacao, situacaoDaMeta, telefoneOficial } from "./regras";

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const MOTIVO_MODELO = "O modelo não está mais aprovado na Meta.";
const JANELA_RESPOSTA_MS = 72 * 60 * 60 * 1000;

/** `X-Hub-Signature-256` = "sha256=" + HMAC-SHA256 hex do corpo cru, comparado em tempo constante. */
export function assinaturaValida(corpo: string, cabecalho: string | null, segredo: string | undefined): boolean {
  if (!segredo || !cabecalho) return false;
  const esperado = Buffer.from("sha256=" + createHmac("sha256", segredo).update(corpo).digest("hex"));
  const recebido = Buffer.from(cabecalho);
  return esperado.length === recebido.length && timingSafeEqual(esperado, recebido);
}

/** Handshake do GET: devolve o challenge se o token bate; senão null. */
export function verificarAssinatura(params: URLSearchParams, segredo: string | undefined): string | null {
  if (!segredo) return null;
  if (params.get("hub.mode") !== "subscribe" || params.get("hub.verify_token") !== segredo) return null;
  return params.get("hub.challenge");
}

function data(segundos: unknown, padrao: Date): Date {
  const n = Number(segundos);
  return Number.isFinite(n) && n > 0 ? new Date(n * 1000) : padrao;
}

async function processarStatus(s: Obj, agora: Date): Promise<void> {
  const nova = ({ sent: "enviado", delivered: "entregue", read: "lido", failed: "falhou" } as Record<string, "enviado" | "entregue" | "lido" | "falhou">)[s.status];
  if (!nova) return;
  const quando = data(s.timestamp, agora);
  // Escrita condicional ao estado lido: se outro status chegou no meio, relê uma vez e reaplica a regra.
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    const envio = await prisma.envioOficial.findUnique({ where: { wamid: String(s.id) } });
    if (!envio) return;
    const proxima = proximaSituacao(envio.situacao as SituacaoEnvioOficial, nova);
    if (!proxima) return;
    const dados: Obj = { situacao: proxima };
    if (proxima === "entregue") dados.entregueEm = quando;
    if (proxima === "lido") {
      dados.lidoEm = quando;
      if (!envio.entregueEm) dados.entregueEm = quando;
    }
    if (proxima === "falhou") {
      const e = s.errors?.[0];
      dados.erro = traduzirErroOficial(typeof e?.code === "number" ? e.code : undefined, String(e?.title ?? e?.message ?? ""));
    }
    const { count } = await prisma.envioOficial.updateMany({ where: { id: envio.id, situacao: envio.situacao }, data: dados });
    if (count > 0) return;
  }
}

function textoDaMensagem(m: Obj): string {
  const t = m.text?.body ?? m.button?.text ?? m.interactive?.button_reply?.title;
  return typeof t === "string" && t ? t.slice(0, 1000) : "[mídia]";
}

/** Devolve true se a mensagem descadastrou o contato. */
async function processarMensagem(m: Obj, contatos: Obj[], agora: Date): Promise<{ gravada: boolean; descadastrou: boolean }> {
  const telefone = telefoneOficial(String(m.from ?? ""));
  if (!telefone) return { gravada: false, descadastrou: false };
  const recebidaEm = data(m.timestamp, agora);
  let contato = await prisma.contatoOficial.findUnique({ where: { telefone } });
  if (!contato) {
    const perfil = contatos.find((c) => c.wa_id === m.from)?.profile?.name ?? contatos[0]?.profile?.name;
    try {
      contato = await prisma.contatoOficial.create({
        data: { telefone, nome: String(perfil || "Sem nome").slice(0, 150), origem: "manual" },
      });
    } catch (e) {
      if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
      contato = await prisma.contatoOficial.findUnique({ where: { telefone } });
      if (!contato) throw e;
    }
  }
  const texto = textoDaMensagem(m);
  const descadastrou = ehDescadastro(texto);

  // Descadastro antes de gravar a resposta: ambos idempotentes, então uma reentrega refaz o que faltou.
  if (descadastrou) {
    if (!contato.descadastradoEm) {
      await prisma.contatoOficial.update({ where: { id: contato.id }, data: { descadastradoEm: agora, motivoDescadastro: "resposta" } });
    }
    await prisma.envioOficial.updateMany({ where: { contatoId: contato.id, situacao: "pendente" }, data: { situacao: "cancelado", erro: "Descadastrado." } });
  }

  let envio = m.context?.id ? await prisma.envioOficial.findUnique({ where: { wamid: String(m.context.id) } }) : null;
  if (!envio) {
    envio = await prisma.envioOficial.findFirst({
      where: { contatoId: contato.id, enviadoEm: { gte: new Date(recebidaEm.getTime() - JANELA_RESPOSTA_MS) } },
      orderBy: { enviadoEm: "desc" },
    });
  }

  // Resposta e etapa na mesma transação; a linha do contato é travada (FOR UPDATE) para a etapa
  // ser calculada sobre o valor atual, mesmo com outra entrega ou um operador mexendo ao mesmo tempo.
  const gravada = await prisma.$transaction(async (tx) => {
    try {
      await tx.respostaOficial.create({
        data: { wamid: String(m.id), contatoId: contato.id, envioId: envio?.id ?? null, texto, descadastrou, recebidaEm },
      });
    } catch (e) {
      // Reentrega (mesmo wamid): não mexe na etapa.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return false;
      throw e;
    }
    const [atual] = await tx.$queryRaw<{ etapaCrm: EtapaCrm | null; descadastradoEm: Date | null; ultimaRespostaEm: Date | null }[]>`
      SELECT etapa_crm AS etapaCrm, descadastrado_em AS descadastradoEm, ultima_resposta_em AS ultimaRespostaEm
      FROM contatos_oficial WHERE id = ${contato.id} FOR UPDATE`;
    if (!atual) throw new Error("Contato sumiu durante o processamento.");
    const ultima = atual.ultimaRespostaEm && atual.ultimaRespostaEm > recebidaEm ? atual.ultimaRespostaEm : recebidaEm;
    await tx.contatoOficial.update({
      where: { id: contato.id },
      data: { etapaCrm: proximaEtapaCrm(atual.etapaCrm, descadastrou, !!atual.descadastradoEm), ultimaRespostaEm: ultima },
    });
    return true;
  });
  if (!gravada) return { gravada: false, descadastrou: false };

  return { gravada: true, descadastrou };
}

/**
 * Grava a situação do modelo. Se ele saiu de `aprovado`, cancela os envios pendentes dos disparos que o usam
 * e conclui os disparos em andamento que ficaram sem pendentes.
 */
export async function aplicarSituacaoModelo(modeloId: string, situacao: SituacaoModeloOficial, motivo: string | null): Promise<void> {
  const antes = await prisma.modeloOficial.findUnique({ where: { id: modeloId } });
  if (!antes) return;
  await prisma.modeloOficial.update({ where: { id: modeloId }, data: { situacao, motivo } });
  if (antes.situacao !== "aprovado" || situacao === "aprovado") return;
  const disparos = await prisma.disparoOficial.findMany({ where: { modeloId } });
  if (disparos.length === 0) return;
  await prisma.envioOficial.updateMany({
    where: { disparoId: { in: disparos.map((d) => d.id) }, situacao: "pendente" },
    data: { situacao: "cancelado", erro: MOTIVO_MODELO },
  });
  for (const d of disparos) {
    if (d.situacao !== "enviando" && d.situacao !== "aprovado") continue;
    // Atômico: só conclui se a situação lida não mudou (cancelado, reenviado…) e não há nada aberto.
    await prisma.disparoOficial.updateMany({
      where: { id: d.id, situacao: d.situacao, envios: { none: { situacao: { in: ["pendente", "enviando"] } } } },
      data: { situacao: "concluido" },
    });
  }
}

async function processarModelo(v: Obj): Promise<boolean> {
  const situacao = situacaoDaMeta(String(v.event ?? ""));
  if (!situacao || v.message_template_id == null) return false;
  const modelo = await prisma.modeloOficial.findUnique({ where: { metaId: String(v.message_template_id) } });
  // Em rascunho o modelo está sendo corrigido aqui: o aviso antigo da Meta não pode desfazer a edição.
  if (!modelo || modelo.situacao === "rascunho") return false;
  const motivo = situacao === "recusado" && v.reason ? String(v.reason).slice(0, 255) : null;
  await aplicarSituacaoModelo(modelo.id, situacao, motivo);
  return true;
}

async function processarQualidade(v: Obj): Promise<void> {
  const atual = await prisma.configuracaoWhatsapp.findUnique({ where: { id: "unica" } });
  const estado: Obj = { ...((atual?.estadoOficial as Obj | null) ?? {}) };
  const qualidade = v.quality_rating ?? (v.event === "FLAGGED" ? "RED" : v.event === "UNFLAGGED" ? "GREEN" : undefined);
  if (qualidade) estado.qualidade = String(qualidade);
  if (v.current_limit) estado.limiteTier = String(v.current_limit);
  await prisma.configuracaoWhatsapp.upsert({
    where: { id: "unica" },
    create: { id: "unica", modelo: MODELO_PADRAO, limiteMensalMicroUsd: LIMITE_PADRAO_MICRO_USD, estadoOficial: estado },
    update: { estadoOficial: estado },
  });
}

/** Erro de um ou mais itens do webhook. Os demais itens foram processados; a rota responde 500 para a Meta reentregar. */
export class ErroWebhook extends Error {
  constructor(
    readonly falhas: number,
    readonly primeiro: unknown,
  ) {
    super(`${falhas} item(ns) do webhook falharam.`, { cause: primeiro });
    this.name = "ErroWebhook";
  }
}

/**
 * Processa cada status, mensagem e mudança de forma independente: um item que falha não impede os outros.
 * No fim, se algum falhou, lança `ErroWebhook` (os handlers são idempotentes, então a reentrega é segura).
 */
export async function processarWebhook(
  corpo: unknown,
  agora: Date,
): Promise<{ status: number; respostas: number; modelos: number; descadastros: number }> {
  const r = { status: 200, respostas: 0, modelos: 0, descadastros: 0 };
  let falhas = 0;
  let primeiro: unknown;
  const tentar = async (fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (e) {
      if (falhas === 0) primeiro = e;
      falhas++;
    }
  };
  const entradas: Obj[] = Array.isArray((corpo as Obj)?.entry) ? (corpo as Obj).entry : [];
  for (const entrada of entradas) {
    for (const mudanca of Array.isArray(entrada?.changes) ? entrada.changes : []) {
      const v: Obj = mudanca?.value ?? {};
      if (mudanca?.field === "messages") {
        for (const s of Array.isArray(v.statuses) ? v.statuses : []) await tentar(() => processarStatus(s, agora));
        for (const m of Array.isArray(v.messages) ? v.messages : []) {
          await tentar(async () => {
            const res = await processarMensagem(m, Array.isArray(v.contacts) ? v.contacts : [], agora);
            if (res.gravada) r.respostas++;
            if (res.descadastrou) r.descadastros++;
          });
        }
      } else if (mudanca?.field === "message_template_status_update") {
        await tentar(async () => {
          if (await processarModelo(v)) r.modelos++;
        });
      } else if (mudanca?.field === "phone_number_quality_update") {
        await tentar(() => processarQualidade(v));
      }
    }
  }
  if (falhas > 0) throw new ErroWebhook(falhas, primeiro);
  return r;
}
