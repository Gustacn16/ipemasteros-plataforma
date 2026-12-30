// Regras puras do módulo Cirurgias: checklist, situação do paciente e o que falta receber.
import type { Tom } from "@/componentes/regras-visuais";

export const PASSOS = ["entradaPaga", "contratoAssinado", "examesSangue", "riscoCirurgico", "consultaPresencial", "lancadoAmigo"] as const;
export type Passo = (typeof PASSOS)[number];
export type Checklist = Record<Passo, boolean>;

export const ROTULO_PASSO: Record<Passo, string> = {
  entradaPaga: "Entrada paga",
  contratoAssinado: "Contrato assinado",
  examesSangue: "Exames de sangue",
  riscoCirurgico: "Risco cirúrgico",
  consultaPresencial: "Consulta presencial",
  lancadoAmigo: "Lançado no Amigo",
};

/** Faltando esse tanto de dias (ou menos), pendência vira urgente. */
export const DIAS_URGENTE = 15;

/** Paciente modelo de transplante opera; os outros produtos (ex.: Tratamento Capilar) não. */
export function ehCirurgico(produto: { tipo: string; nome: string }): boolean {
  return produto.tipo === "paciente_modelo" && /transplante/i.test(produto.nome);
}

/** Dias de `hoje` até `dia` ("AAAA-MM-DD"); negativo se já passou. */
export function diasAte(dia: string, hoje: string): number {
  return Math.round((Date.parse(`${dia}T00:00:00Z`) - Date.parse(`${hoje}T00:00:00Z`)) / 86_400_000);
}

export function pendencias(c: Checklist): Passo[] {
  return PASSOS.filter((p) => !c[p]);
}

export type Situacao = "realizada" | "sem_data" | "passou" | "pronto" | "urgente" | "em_preparo";

export const ROTULO_SITUACAO: Record<Situacao, string> = {
  realizada: "Realizada",
  sem_data: "Sem data",
  passou: "Data passou",
  pronto: "Pronto",
  urgente: "Urgente",
  em_preparo: "Em preparo",
};
export const TOM_SITUACAO: Record<Situacao, Tom> = {
  realizada: "neutro",
  sem_data: "informacao",
  passou: "perigo",
  pronto: "sucesso",
  urgente: "perigo",
  em_preparo: "atencao",
};

export function situacaoDoPaciente(p: { checklist: Checklist; dia: string | null; realizada: boolean }, hoje: string): Situacao {
  if (p.realizada) return "realizada";
  if (!p.dia) return "sem_data";
  const dias = diasAte(p.dia, hoje);
  if (dias < 0) return "passou";
  if (pendencias(p.checklist).length === 0) return "pronto";
  return dias <= DIAS_URGENTE ? "urgente" : "em_preparo";
}

/** "em 13 dias", "hoje", "há 2 dias". */
export function textoDias(dias: number): string {
  if (dias === 0) return "hoje";
  const n = Math.abs(dias);
  const texto = `${n} ${n === 1 ? "dia" : "dias"}`;
  return dias > 0 ? `em ${texto}` : `há ${texto}`;
}

/** Total menos o recebido, nunca negativo. Strings "5500.00". */
export function faltaPagar(total: string, recebido: string): string {
  const centavos = Math.round(Number(total) * 100) - Math.round(Number(recebido) * 100);
  return (Math.max(0, centavos) / 100).toFixed(2);
}

const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** "2027-01-23" → "Sáb 23 jan". */
export function rotuloDia(dia: string): string {
  const d = new Date(`${dia}T00:00:00Z`);
  return `${DIAS[d.getUTCDay()]} ${d.getUTCDate()} ${MESES[d.getUTCMonth()]}`;
}
