// Regras puras da API oficial do WhatsApp (Meta). São Paulo é UTC-3 fixo.
import type { CabecalhoModeloOficial, CategoriaModeloOficial, EtapaCrm, SituacaoEnvioOficial, SituacaoModeloOficial } from "@/generated/prisma/client";
import { chaveTelefone } from "@/modulos/whatsapp/regras/captura";

export const MAX_LOTE = 300;
export const PRESO_MIN = 10;
export const MAX_NUMEROS_DIGITADOS = 20;
export const MAX_VIDEO_BYTES = 15 * 1024 * 1024;
export const MAX_IMAGEM_BYTES = 5 * 1024 * 1024;

export type CampoVariavel = "nome" | "primeiro_nome" | "turma" | "data_formatura";

export type BotaoModelo = { tipo: "url" | "resposta"; texto: string; url?: string };

export type EntradaModelo = {
  nome: string;
  categoria: CategoriaModeloOficial;
  cabecalho: CabecalhoModeloOficial;
  cabecalhoTexto: string | null;
  corpo: string;
  exemplos: string[];
  rodape: string | null;
  botoes: BotaoModelo[];
};

/** "55" + chave do telefone (DDD + nono dígito), ou null se não for um número brasileiro válido. */
export function telefoneOficial(digitos: string | null | undefined): string | null {
  const chave = chaveTelefone(digitos);
  if (!chave || (chave.length !== 10 && chave.length !== 11)) return null;
  return "55" + chave;
}

/** Números das variáveis {{n}} do texto, em ordem de aparição e sem repetir. */
export function variaveisDoTexto(texto: string): number[] {
  const vistos: number[] = [];
  for (const m of texto.matchAll(/\{\{(\d+)\}\}/g)) {
    const n = Number(m[1]);
    if (!vistos.includes(n)) vistos.push(n);
  }
  return vistos;
}

function emSequencia(nums: number[]): boolean {
  return nums.every((n, i) => n === i + 1);
}

/** Devolve a primeira mensagem de erro das regras da Meta, ou null se o modelo é válido. */
export function validarModelo(m: EntradaModelo): string | null {
  if (!/^[a-z0-9_]{1,512}$/.test(m.nome)) {
    return "O nome só pode ter letras minúsculas, números e _ (até 512 caracteres).";
  }
  if (!m.corpo.trim()) return "Escreva o texto da mensagem.";
  if (m.corpo.length > 1024) return "O texto passa de 1.024 caracteres.";
  const vars = variaveisDoTexto(m.corpo);
  if (!emSequencia(vars)) return "As variáveis devem seguir em sequência: {{1}}, {{2}}, {{3}}, sem pular número.";
  for (let i = 0; i < vars.length; i++) {
    if (!m.exemplos[i]?.trim()) return `Falta o exemplo da variável {{${i + 1}}}.`;
  }
  if (m.cabecalho === "texto") {
    const t = m.cabecalhoTexto ?? "";
    if (!t.trim()) return "Escreva o texto do cabeçalho.";
    if (t.length > 60) return "O cabeçalho passa de 60 caracteres.";
    if (variaveisDoTexto(t).length > 0) return "O cabeçalho de texto não pode ter variáveis.";
  }
  if (m.rodape && m.rodape.length > 60) return "O rodapé passa de 60 caracteres.";
  if (m.botoes.length > 3) return "São permitidos no máximo 3 botões.";
  if (new Set(m.botoes.map((b) => b.tipo)).size > 1) return "Os botões devem ser todos do mesmo tipo (link ou resposta).";
  for (const b of m.botoes) {
    if (!b.texto.trim()) return "Todo botão precisa de texto.";
    if (b.texto.length > 25) return "O texto do botão passa de 25 caracteres.";
    if (b.tipo === "url" && !/^https:\/\/\S+$/.test(b.url ?? "")) return "O link do botão deve começar com https://.";
  }
  return null;
}

const TIERS: Record<string, number> = {
  TIER_250: 250,
  TIER_1K: 1000,
  TIER_2K: 2000,
  TIER_10K: 10000,
  TIER_100K: 100000,
  TIER_UNLIMITED: 100000,
};

/** Limite diário de conversas do número, a partir do messaging_limit_tier da Meta (padrão 250). */
export function limiteDoTier(tier: string | null | undefined): number {
  return (tier && TIERS[tier]) || 250;
}

export function custoEstimado(
  pessoas: number,
  categoria: CategoriaModeloOficial,
  precos: { utilidade: number; marketing: number },
): number {
  return pessoas * (categoria === "marketing" ? precos.marketing : precos.utilidade);
}

/** 8h ≤ hora de São Paulo < 20h. */
export function dentroDoHorario(agora: Date): boolean {
  const hora = new Date(agora.getTime() - 3 * 60 * 60 * 1000).getUTCHours();
  return hora >= 8 && hora < 20;
}

const ORDEM: Record<string, number> = { enviado: 1, entregue: 2, lido: 3 };

/** Próxima situação do envio ao receber um status da Meta; null = ignorar. */
export function proximaSituacao(
  atual: SituacaoEnvioOficial,
  nova: "enviado" | "entregue" | "lido" | "falhou",
): SituacaoEnvioOficial | null {
  if (nova === "falhou") {
    return atual === "pendente" || atual === "enviando" || atual === "enviado" ? "falhou" : null;
  }
  if (atual === "cancelado" || atual === "falhou") return null;
  return ORDEM[nova] > (ORDEM[atual] ?? 0) ? nova : null;
}

function normalizar(s: string): string {
  return s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim().replace(/\s+/g, " ");
}

/** Mensagem de descadastro: palavra-chave (até 3 palavras) ou o texto do botão "Não quero receber". */
export function ehDescadastro(texto: string): boolean {
  const t = normalizar(texto);
  if (t === "nao quero receber") return true;
  const palavras = t.split(" ").filter(Boolean);
  if (palavras.length === 0 || palavras.length > 3) return false;
  return palavras.some((p) => ["sair", "parar", "pare", "cancelar", "descadastrar"].includes(p.replace(/[^a-z]/g, "")));
}

/** Etapa do CRM depois de uma resposta nova: descadastro → saiu; saiu não muda; sem etapa e já descadastrado → saiu; resolvida/sem interesse/primeira → nova. */
export function proximaEtapaCrm(atual: EtapaCrm | null, descadastrou: boolean, jaDescadastrado = false): EtapaCrm {
  if (descadastrou || atual === "saiu" || (atual === null && jaDescadastrado)) return "saiu";
  if (atual === "em_atendimento") return "em_atendimento";
  return "nova";
}

type Componente =
  | { type: "header"; parameters: [{ type: "image"; image: { link: string } } | { type: "video"; video: { link: string } }] }
  | { type: "body"; parameters: { type: "text"; text: string }[] };

/** Monta o array `components` do envio da Meta (cabeçalho de mídia e corpo). */
export function componentesDoEnvio(
  modelo: { cabecalho: CabecalhoModeloOficial },
  parametros: string[],
  linkMidia: string | null,
): Componente[] {
  const componentes: Componente[] = [];
  if (linkMidia && modelo.cabecalho === "imagem") {
    componentes.push({ type: "header", parameters: [{ type: "image", image: { link: linkMidia } }] });
  } else if (linkMidia && modelo.cabecalho === "video") {
    componentes.push({ type: "header", parameters: [{ type: "video", video: { link: linkMidia } }] });
  }
  if (parametros.length > 0) {
    componentes.push({ type: "body", parameters: parametros.map((text) => ({ type: "text", text })) });
  }
  return componentes;
}


const SITUACAO_META: Record<string, SituacaoModeloOficial> = {
  APPROVED: "aprovado",
  REJECTED: "recusado",
  PAUSED: "pausado",
  DISABLED: "desativado",
  PENDING: "em_analise",
  IN_APPEAL: "em_analise",
};

/** Status de modelo da Meta (APPROVED, PENDING...) na situação do sistema; null se desconhecido. */
export function situacaoDaMeta(status: string): SituacaoModeloOficial | null {
  return SITUACAO_META[status.toUpperCase()] ?? null;
}
