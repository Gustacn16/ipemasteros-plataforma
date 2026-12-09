// Alertas e números do topo da visão geral do Acadêmico. Funções puras.

/** Onboarding pendente há mais que isso vira alerta. */
export const HORAS_ALERTA_ONBOARDING = 24;

/** Itens esperando há mais de `limite` horas (contadas desde `desde`), o mais antigo primeiro. */
export function onboardingAtrasado<T extends { desde: Date }>(itens: readonly T[], agora: Date, limite = HORAS_ALERTA_ONBOARDING) {
  return itens
    .map((i) => ({ ...i, horas: Math.floor((agora.getTime() - i.desde.getTime()) / 3_600_000) }))
    .filter((i) => i.horas > limite)
    .sort((a, b) => b.horas - a.horas);
}

/** "há 30 h" até dois dias; depois "há 3 dias". */
export function textoEspera(horas: number): string {
  return horas < 48 ? `há ${horas} h` : `há ${Math.floor(horas / 24)} dias`;
}

/** Porcentagem inteira; sem total, `null`. */
export function percentual(parte: number, total: number): number | null {
  return total > 0 ? Math.round((parte / total) * 100) : null;
}
