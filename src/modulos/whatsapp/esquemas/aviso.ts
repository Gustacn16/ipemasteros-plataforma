import { z } from "zod";
import { MAX_GRUPOS_POR_AVISO, MAX_TEXTO_AVISO } from "../regras/avisos";

/** `agendadoPara` chega como horário local de São Paulo, `YYYY-MM-DDTHH:MM`. */
const HORARIO_LOCAL = /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/;

/** Rejeita datas impossíveis (31/02): o instante, de volta em São Paulo, tem de ser igual à entrada. */
function dataValida(s: string): boolean {
  const d = new Date(`${s}:00-03:00`);
  if (Number.isNaN(d.getTime())) return false;
  return new Date(d.getTime() - 3 * 3600 * 1000).toISOString().slice(0, 16) === s;
}

export const horarioLocalSaoPaulo = z
  .string()
  .regex(HORARIO_LOCAL, "Informe a data e a hora do envio.")
  .refine((s) => dataValida(s), "Informe uma data válida.");

export const esquemaAviso = z.object({
  id: z.string().min(1).max(40).optional(),
  texto: z
    .string()
    .trim()
    .min(1, "Escreva o texto do aviso.")
    .max(MAX_TEXTO_AVISO, `O texto pode ter no máximo ${MAX_TEXTO_AVISO} caracteres.`),
  agendadoPara: horarioLocalSaoPaulo,
  grupos: z
    .array(z.string().min(1).max(40))
    .min(1, "Escolha ao menos um grupo.")
    .max(MAX_GRUPOS_POR_AVISO, `Um aviso vai a no máximo ${MAX_GRUPOS_POR_AVISO} grupos.`)
    .transform((ids) => [...new Set(ids)]),
});

export type DadosAviso = z.infer<typeof esquemaAviso>;

/** Converte o horário local de São Paulo (UTC-3 fixo) para um instante. */
export function horarioSaoPauloParaData(s: string): Date {
  return new Date(`${s}:00-03:00`);
}
