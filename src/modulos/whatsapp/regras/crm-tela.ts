import type { EtapaCrm } from "@/generated/prisma/client";

/** Etapas na ordem das colunas do quadro. */
export const ETAPAS_CRM: EtapaCrm[] = [
  "nova",
  "em_atendimento",
  "resolvida",
  "sem_interesse",
  "saiu",
];

export const ROTULO_ETAPA_CRM: Record<EtapaCrm, string> = {
  nova: "Nova",
  em_atendimento: "Em atendimento",
  resolvida: "Resolvida",
  sem_interesse: "Sem interesse",
  saiu: "Saiu",
};

/** Texto curto para o cartão: tira quebras de linha e corta com reticências. */
export function resumirTexto(texto: string, max = 80): string {
  const limpo = texto.replace(/\s+/g, " ").trim();
  return limpo.length > max ? `${limpo.slice(0, max - 1).trimEnd()}…` : limpo;
}

/** "Maria da Silva" → "MS"; sem nome → "?". */
export function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return "?";
  const primeira = partes[0]![0]!;
  const ultima = partes.length > 1 ? partes[partes.length - 1]![0]! : "";
  return (primeira + ultima).toLocaleUpperCase("pt-BR");
}

/** "agora", "há 5 min", "há 3 h", "ontem", "há 4 dias", "há 2 meses". */
export function tempoRelativo(data: Date, agora: Date): string {
  const seg = Math.max(
    0,
    Math.floor((agora.getTime() - data.getTime()) / 1000),
  );
  if (seg < 60) return "agora";
  const min = Math.floor(seg / 60);
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.floor(h / 24);
  if (d === 1) return "ontem";
  if (d < 30) return `há ${d} dias`;
  const m = Math.floor(d / 30);
  if (m >= 12) return "há mais de 1 ano";
  return m === 1 ? "há 1 mês" : `há ${m} meses`;
}
