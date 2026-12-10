import type { SituacaoModeloOficial } from "@/generated/prisma/client";

export const ROTULO_SITUACAO: Record<SituacaoModeloOficial, string> = {
  rascunho: "Rascunho",
  em_analise: "Em análise",
  aprovado: "Aprovado",
  recusado: "Recusado",
  pausado: "Pausado",
  desativado: "Desativado",
};

/** Rascunho cinza, em análise amarelo, aprovado verde, recusado vermelho, pausado laranja, desativado cinza escuro. */
export const CLASSE_SITUACAO: Record<SituacaoModeloOficial, string> = {
  rascunho: "bg-gray-100 text-gray-700 dark:bg-gray-500/20 dark:text-gray-300",
  em_analise:
    "bg-yellow-100 text-yellow-900 dark:bg-yellow-500/20 dark:text-yellow-200",
  aprovado:
    "bg-green-100 text-green-800 dark:bg-green-500/20 dark:text-green-300",
  recusado: "bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-300",
  pausado:
    "bg-orange-100 text-orange-800 dark:bg-orange-500/20 dark:text-orange-300",
  desativado: "bg-gray-300 text-gray-900 dark:bg-gray-700 dark:text-gray-100",
};

export const ROTULO_CATEGORIA = {
  marketing: "Marketing",
  utilidade: "Utilidade",
} as const;

export const ROTULO_CABECALHO = {
  nenhum: "Nenhum",
  texto: "Texto",
  imagem: "Imagem",
  video: "Vídeo",
} as const;
