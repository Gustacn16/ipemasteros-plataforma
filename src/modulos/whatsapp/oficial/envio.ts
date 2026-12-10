import "server-only";
import { ErroMeta } from "@/lib/meta-graph";
import { prisma } from "@/lib/prisma";
import { descreverErro } from "@/modulos/nexu/servicos/descrever-erro";
import { LIMITE_PADRAO_MICRO_USD, MODELO_PADRAO } from "../servicos/configuracao";
import { criarClienteOficial, lerConfigOficial, type ConfigOficial } from "./cliente";
import { precosELimite } from "./disparos";
import { sincronizarModelos } from "./modelos";
import { componentesDoEnvio, dentroDoHorario, limiteDoTier, MAX_LOTE, PRESO_MIN } from "./regras";

// Envio dos disparos oficiais pelo cron. Regra de ouro: um envio nunca sai duas vezes sem ação
// humana. Por isso cada envio é "pego" (pendente → enviando) com updateMany condicional antes
// de chamar a Meta, e o que fica preso em "enviando" vira "falhou", nunca volta para a fila.
// Logs só com códigos: nada de telefone, texto ou token.

type ClienteOficial = Pick<ReturnType<typeof criarClienteOficial>, "enviarModelo" | "estadoNumero">;
export type DepsOficial = { cliente?: ClienteOficial; config?: ConfigOficial | null };

export type ResultadoLoteOficial = {
  configurada: boolean;
  enviados: number;
  falhas: number;
  presos: number;
  foraDoHorario: boolean;
  limiteAtingido: boolean;
};

const ERRO_PRESO = "A Meta não confirmou o envio.";
const ERRO_MIDIA = "Mídia do modelo indisponível.";
const ERRO_DESCADASTRO = "Descadastrado.";
const ERRO_CONSENTIMENTO = "Sem consentimento para marketing.";
const ERRO_MODELO = "O modelo não está mais aprovado na Meta.";
const ERRO_GENERICO = "Não foi possível falar com a Meta.";
/** Erros do token (vencido ou sem permissão): o lote inteiro para. */
const CODIGOS_TOKEN = new Set([190, 10, 200]);
const DIA_MS = 24 * 60 * 60 * 1000;

function resolverDeps(deps: DepsOficial | undefined): { config: ConfigOficial; cliente: ClienteOficial } | null {
  const config = deps && "config" in deps ? deps.config : lerConfigOficial();
  if (!config) return null;
  return { config, cliente: deps?.cliente ?? criarClienteOficial(config) };
}

function linkDaMidia(nome: string | undefined): string | null {
  const base = process.env.BETTER_AUTH_URL?.replace(/\/+$/, "");
  if (!base || !nome) return null;
  return `${base}/api/whatsapp-oficial/midia/${nome}`;
}

export async function enviarLoteOficial(agora: Date, deps?: DepsOficial): Promise<ResultadoLoteOficial> {
  const r: ResultadoLoteOficial = { configurada: false, enviados: 0, falhas: 0, presos: 0, foraDoHorario: false, limiteAtingido: false };
  const resolvido = resolverDeps(deps);
  if (!resolvido) return r;
  r.configurada = true;
  const { cliente } = resolvido;

  // 1. Presos em "enviando" há mais de 10 min: não se sabe se a Meta recebeu, então falham (sem reenvio automático).
  // `atualizadoEm` é gravado pelo banco, por isso o corte usa o relógio real.
  const presos = await prisma.envioOficial.updateMany({
    where: { situacao: "enviando", atualizadoEm: { lt: new Date(Date.now() - PRESO_MIN * 60 * 1000) } },
    data: { situacao: "falhou", erro: ERRO_PRESO },
  });
  r.presos = presos.count;

  // 2. Disparos aprovados que já venceram passam a "enviando".
  await prisma.disparoOficial.updateMany({
    where: { situacao: "aprovado", agendadoPara: { lte: agora } },
    data: { situacao: "enviando" },
  });

  // 3. Só entre 8h e 20h de São Paulo.
  if (!dentroDoHorario(agora)) {
    r.foraDoHorario = true;
    return r;
  }

  // 4. Vaga do lote: limite diário do número menos o que a Meta aceitou nas últimas 24 h.
  const linha = await prisma.configuracaoWhatsapp.findUnique({ where: { id: "unica" } });
  const tier = (linha?.estadoOficial as { limiteTier?: string | null } | null)?.limiteTier ?? null;
  const ultimas24h = await prisma.envioOficial.count({ where: { enviadoEm: { gte: new Date(agora.getTime() - DIA_MS) } } });
  const vaga = Math.min(MAX_LOTE, limiteDoTier(tier) - ultimas24h);

  if (vaga <= 0) {
    r.limiteAtingido = true;
  } else {
    await enviarPendentes(agora, vaga, cliente, r);
  }

  // 5. Disparo em envio sem nada pendente ou em andamento → concluído.
  await concluirDisparos();
  return r;
}

async function enviarPendentes(agora: Date, vaga: number, cliente: ClienteOficial, r: ResultadoLoteOficial): Promise<void> {
  const { precos } = await precosELimite();
  const envios = await prisma.envioOficial.findMany({
    where: { situacao: "pendente", disparo: { situacao: "enviando" } },
    orderBy: [{ disparo: { agendadoPara: "asc" } }, { id: "asc" }],
    take: vaga,
    select: {
      id: true,
      parametros: true,
      contato: { select: { telefone: true, descadastradoEm: true, consentimentoMarketing: true } },
      disparo: {
        select: {
          modelo: { select: { nome: true, categoria: true, cabecalho: true, situacao: true, midia: { select: { nome: true } } } },
        },
      },
    },
  });

  for (const envio of envios) {
    const modelo = envio.disparo.modelo;
    const naFila = { id: envio.id, situacao: "pendente" as const };

    if (envio.contato.descadastradoEm) {
      await prisma.envioOficial.updateMany({ where: naFila, data: { situacao: "cancelado", erro: ERRO_DESCADASTRO } });
      continue;
    }
    if (modelo.categoria === "marketing" && !envio.contato.consentimentoMarketing) {
      await prisma.envioOficial.updateMany({ where: naFila, data: { situacao: "cancelado", erro: ERRO_CONSENTIMENTO } });
      continue;
    }
    if (modelo.situacao !== "aprovado") {
      await prisma.envioOficial.updateMany({ where: naFila, data: { situacao: "cancelado", erro: ERRO_MODELO } });
      continue;
    }
    const comMidia = modelo.cabecalho === "imagem" || modelo.cabecalho === "video";
    const link = comMidia ? linkDaMidia(modelo.midia?.nome) : null;
    if (comMidia && !link) {
      const f = await prisma.envioOficial.updateMany({ where: naFila, data: { situacao: "falhou", erro: ERRO_MIDIA } });
      r.falhas += f.count;
      continue;
    }

    // Claim: só quem muda pendente → enviando chama a Meta. Outro cron em paralelo recebe count 0.
    const pego = await prisma.envioOficial.updateMany({ where: naFila, data: { situacao: "enviando" } });
    if (pego.count === 0) continue;

    let wamid: string;
    try {
      const parametros = Array.isArray(envio.parametros) ? envio.parametros.map(String) : [];
      ({ wamid } = await cliente.enviarModelo(
        envio.contato.telefone,
        { nome: modelo.nome, idioma: "pt_BR" },
        componentesDoEnvio(modelo, parametros, link),
      ));
    } catch (e) {
      const codigo = e instanceof ErroMeta ? e.codigo : undefined;
      const erro = e instanceof ErroMeta ? e.message.slice(0, 255) : ERRO_GENERICO;
      if (!(e instanceof ErroMeta)) console.error("[whatsapp-oficial] falha inesperada no envio:", descreverErro(e));
      await prisma.envioOficial.updateMany({ where: { id: envio.id, situacao: "enviando" }, data: { situacao: "falhou", erro } });
      r.falhas++;
      if (codigo !== undefined && CODIGOS_TOKEN.has(codigo)) {
        // Token inválido: para o lote. Os demais nunca foram pegos (o claim é um por vez) e seguem pendentes.
        console.error("[whatsapp-oficial] lote interrompido por erro do token:", codigo);
        return;
      }
      continue;
    }

    // A Meta aceitou: grava por id, mesmo que outro processo tenha mexido, porque a mensagem saiu.
    await prisma.envioOficial.update({
      where: { id: envio.id },
      data: {
        situacao: "enviado",
        wamid,
        enviadoEm: agora,
        erro: null,
        custoMicroUsd: modelo.categoria === "marketing" ? precos.marketing : precos.utilidade,
      },
    });
    r.enviados++;
  }
}

async function concluirDisparos(): Promise<void> {
  const disparos = await prisma.disparoOficial.findMany({ where: { situacao: "enviando" }, select: { id: true } });
  for (const d of disparos) {
    // Atômico: conclui só se ainda está "enviando" e sem nada pendente ou em envio (um reenvio ou cancelamento no meio vence).
    await prisma.disparoOficial.updateMany({
      where: { id: d.id, situacao: "enviando", envios: { none: { situacao: { in: ["pendente", "enviando"] } } } },
      data: { situacao: "concluido" },
    });
  }
}

/** Lê nome, qualidade e limite do número na Meta e grava em `estadoOficial`. Nunca lança. */
export async function atualizarEstadoOficial(agora: Date, deps?: DepsOficial): Promise<void> {
  try {
    const resolvido = resolverDeps(deps);
    if (!resolvido) return;
    const estado = await resolvido.cliente.estadoNumero();
    const estadoOficial = { ...estado, lidoEm: agora.toISOString() };
    await prisma.configuracaoWhatsapp.upsert({
      where: { id: "unica" },
      create: { id: "unica", modelo: MODELO_PADRAO, limiteMensalMicroUsd: LIMITE_PADRAO_MICRO_USD, estadoOficial },
      update: { estadoOficial },
    });
  } catch (e) {
    console.error("[whatsapp-oficial] falha ao ler o estado do número:", e instanceof ErroMeta ? (e.codigo ?? "meta") : descreverErro(e));
  }
}

/** Uma vez por hora (com config): sincroniza os modelos e o estado do número. Nunca lança. */
export async function sincronizarOficialSeVencido(agora: Date, deps?: DepsOficial): Promise<{ sincronizou: boolean }> {
  if (!resolverDeps(deps)) return { sincronizou: false };
  try {
    const linha = await prisma.configuracaoWhatsapp.findUnique({ where: { id: "unica" }, select: { modelosSincronizadosEm: true } });
    const ultima = linha?.modelosSincronizadosEm;
    if (ultima && agora.getTime() - ultima.getTime() < 60 * 60 * 1000) return { sincronizou: false };
    await sincronizarModelos(agora);
  } catch (e) {
    console.error("[whatsapp-oficial] falha ao sincronizar os modelos:", descreverErro(e));
    await atualizarEstadoOficial(agora, deps);
    return { sincronizou: false };
  }
  await atualizarEstadoOficial(agora, deps);
  return { sincronizou: true };
}
