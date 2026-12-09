import "server-only";
import { z } from "zod";
import { registrarAuditoria } from "@/lib/auditoria";
import { ErroNegocio } from "@/lib/erros";
import { ErroMeta } from "@/lib/meta-graph";
import { ErroPermissao, temPermissao } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import type { UsuarioAtual } from "@/lib/sessao";
import { LIMITE_PADRAO_MICRO_USD, MODELO_PADRAO } from "../servicos/configuracao";
import { criarClienteOficial, lerConfigOficial } from "./cliente";
import { gastoDoMes, precosELimite } from "./disparos";

const ESCOPO = "whatsapp:oficial";

export type EstadoOficial = { nome: string; telefone: string; qualidade: string; limiteTier: string | null; lidoEm: string };

const esquemaEstado = z.object({
  nome: z.string(),
  telefone: z.string(),
  qualidade: z.string(),
  limiteTier: z.string().nullable(),
  lidoEm: z.string(),
});

function exigir(ator: UsuarioAtual) {
  if (!temPermissao(ator.papel, ESCOPO)) throw new ErroPermissao(ESCOPO);
}

/** Último estado do número lido da Meta (guardado pelo cron). `null` se nunca foi lido ou está ilegível. */
export async function lerEstadoOficial(): Promise<EstadoOficial | null> {
  const linha = await prisma.configuracaoWhatsapp.findUnique({ where: { id: "unica" }, select: { estadoOficial: true } });
  const lido = esquemaEstado.safeParse(linha?.estadoOficial);
  return lido.success ? lido.data : null;
}

export async function obterAjustesOficial(ator: UsuarioAtual) {
  exigir(ator);
  const [{ precos, limite }, gasto, estado] = await Promise.all([precosELimite(), gastoDoMes(new Date()), lerEstadoOficial()]);
  const configurada = lerConfigOficial() !== null;
  return {
    configurada,
    webhookPronto: Boolean(process.env.WHATSAPP_OFICIAL_APP_SECRET && process.env.WHATSAPP_OFICIAL_VERIFICACAO),
    precos,
    limiteMicroUsd: limite,
    gastoDoMesMicroUsd: gasto,
    estado: configurada ? estado : null,
  };
}

/** Aceita número ou texto com vírgula ("0,0068"). Vazio não vale 0: é recusado. Precisa ser > 0 (ao menos 1 micro-US$). */
const usd = (max: number, rotulo: string) =>
  z
    .union([z.number(), z.string()])
    .transform((v) => {
      if (typeof v === "number") return v;
      const t = v.trim();
      return t === "" ? Number.NaN : Number(t.replace(",", "."));
    })
    .pipe(
      z
        .number({ error: `${rotulo}: informe um número.` })
        .finite(`${rotulo}: informe um número.`)
        .min(0.000001, `${rotulo}: maior que US$ 0 e até US$ ${max}.`)
        .max(max, `${rotulo}: maior que US$ 0 e até US$ ${max}.`),
    );

const esquemaAjustes = z.object({
  precoUtilidadeUsd: usd(1, "Preço de utilidade"),
  precoMarketingUsd: usd(1, "Preço de marketing"),
  limiteUsd: usd(500, "Limite do mês"),
});

const micro = (valor: number) => Math.round(valor * 1_000_000);

export async function salvarAjustesOficial(ator: UsuarioAtual, dados: unknown): Promise<void> {
  exigir(ator);
  const lido = esquemaAjustes.safeParse(dados);
  if (!lido.success) throw new ErroNegocio(lido.error.issues[0]?.message ?? "Ajustes inválidos.");
  const valores = {
    precoUtilidadeMicroUsd: micro(lido.data.precoUtilidadeUsd),
    precoMarketingMicroUsd: micro(lido.data.precoMarketingUsd),
    limiteOficialMicroUsd: micro(lido.data.limiteUsd),
  };
  await prisma.configuracaoWhatsapp.upsert({
    where: { id: "unica" },
    create: { id: "unica", modelo: MODELO_PADRAO, limiteMensalMicroUsd: LIMITE_PADRAO_MICRO_USD, ...valores, atualizadoPorId: ator.id },
    update: { ...valores, atualizadoPorId: ator.id },
  });
  await registrarAuditoria({
    usuarioId: ator.id,
    acao: "whatsapp.oficial.ajustes",
    entidade: "ConfiguracaoWhatsapp",
    entidadeId: "unica",
    diff: valores,
  });
}

/** Inscreve o app da Meta na conta do WhatsApp para os avisos (status e respostas) chegarem ao webhook. */
export async function ligarWebhook(ator: UsuarioAtual): Promise<void> {
  exigir(ator);
  const config = lerConfigOficial();
  if (!config) throw new ErroNegocio("API oficial não configurada.");
  try {
    await criarClienteOficial(config).inscreverApp();
  } catch (e) {
    if (e instanceof ErroMeta) throw new ErroNegocio(e.message);
    throw e;
  }
  await registrarAuditoria({ usuarioId: ator.id, acao: "whatsapp.oficial.webhook", entidade: "ConfiguracaoWhatsapp", entidadeId: "unica" });
}
