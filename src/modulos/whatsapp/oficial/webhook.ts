import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { Prisma, type SituacaoEnvioOficial, type SituacaoModeloOficial } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { traduzirErroOficial } from "./cliente";
import { ehDescadastro, proximaSituacao, telefoneOficial } from "./regras";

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

  try {
    await prisma.respostaOficial.create({
      data: { wamid: String(m.id), contatoId: contato.id, envioId: envio?.id ?? null, texto, descadastrou, recebidaEm },
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { gravada: false, descadastrou: false };
    throw e;
  }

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
    const abertos = await prisma.envioOficial.count({ where: { disparoId: d.id, situacao: { in: ["pendente", "enviando"] } } });
    if (abertos === 0) await prisma.disparoOficial.update({ where: { id: d.id }, data: { situacao: "concluido" } });
  }
}

const SITUACAO_META: Record<string, SituacaoModeloOficial> = {
  APPROVED: "aprovado",
  REJECTED: "recusado",
  PAUSED: "pausado",
  DISABLED: "desativado",
  PENDING: "em_analise",
};

async function processarModelo(v: Obj): Promise<boolean> {
  const situacao = SITUACAO_META[String(v.event ?? "").toUpperCase()];
  if (!situacao || v.message_template_id == null) return false;
  const modelo = await prisma.modeloOficial.findUnique({ where: { metaId: String(v.message_template_id) } });
  if (!modelo) return false;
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
    create: { id: "unica", modelo: "claude-opus-5-5", limiteMensalMicroUsd: 80_000_000, estadoOficial: estado },
    update: { estadoOficial: estado },
  });
}

export async function processarWebhook(
  corpo: unknown,
  agora: Date,
): Promise<{ status: number; respostas: number; modelos: number; descadastros: number }> {
  const r = { status: 200, respostas: 0, modelos: 0, descadastros: 0 };
  const entradas: Obj[] = Array.isArray((corpo as Obj)?.entry) ? (corpo as Obj).entry : [];
  for (const entrada of entradas) {
    for (const mudanca of Array.isArray(entrada?.changes) ? entrada.changes : []) {
      const v: Obj = mudanca?.value ?? {};
      if (mudanca.field === "messages") {
        for (const s of Array.isArray(v.statuses) ? v.statuses : []) await processarStatus(s, agora);
        for (const m of Array.isArray(v.messages) ? v.messages : []) {
          const res = await processarMensagem(m, Array.isArray(v.contacts) ? v.contacts : [], agora);
          if (res.gravada) r.respostas++;
          if (res.descadastrou) r.descadastros++;
        }
      } else if (mudanca.field === "message_template_status_update") {
        if (await processarModelo(v)) r.modelos++;
      } else if (mudanca.field === "phone_number_quality_update") {
        await processarQualidade(v);
      }
    }
  }
  return r;
}
