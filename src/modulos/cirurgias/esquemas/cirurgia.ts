import { z } from "zod";
import { lerReais } from "@/lib/dinheiro";
import { PASSOS } from "../regras/cirurgia";

const dia = z
  .string("Informe a data")
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data")
  .refine((d) => {
    const t = Date.parse(`${d}T00:00:00Z`);
    return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === d;
  }, "Data inválida");

export const esquemaDataCirurgia = z.object({
  dia,
  descricao: z.string().trim().min(1, "Informe a turma").max(80, "Use até 80 caracteres"),
  vagas: z
    .string("Informe as vagas")
    .trim()
    .min(1, "Informe as vagas")
    .transform(Number)
    .pipe(z.number("Número inválido").int("Use um número inteiro").min(1, "Ao menos 1 vaga").max(20, "Use até 20 vagas")),
});
export type DadosDataCirurgia = z.infer<typeof esquemaDataCirurgia>;

export const esquemaPasso = z.enum(PASSOS);

export const esquemaValorRecebido = z.string().transform((v, ctx) => {
  const valor = lerReais(v.trim() ? v : "0");
  if (valor === null || Number(valor) > 9_999_999) {
    ctx.addIssue({ code: "custom", message: "Valor inválido" });
    return z.NEVER;
  }
  return valor;
});
