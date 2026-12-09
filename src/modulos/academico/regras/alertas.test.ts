import { describe, expect, it } from "vitest";
import { onboardingAtrasado, percentual, textoEspera } from "./alertas";

const agora = new Date("2026-12-09T15:00:00Z");
const horasAtras = (h: number) => new Date(agora.getTime() - h * 3_600_000);

describe("onboardingAtrasado", () => {
  it("só entra quem espera há mais de 24 horas, o mais antigo primeiro", () => {
    const itens = [
      { id: "a", desde: horasAtras(10) },
      { id: "b", desde: horasAtras(30) },
      { id: "c", desde: horasAtras(24) },
      { id: "d", desde: horasAtras(100) },
    ];
    expect(onboardingAtrasado(itens, agora).map((i) => [i.id, i.horas])).toEqual([
      ["d", 100],
      ["b", 30],
    ]);
  });

  it("aceita outro limite", () => {
    expect(onboardingAtrasado([{ desde: horasAtras(5) }], agora, 4)).toHaveLength(1);
  });
});

describe("textoEspera", () => {
  it("em horas até 2 dias, depois em dias", () => {
    expect(textoEspera(25)).toBe("há 25 h");
    expect(textoEspera(47)).toBe("há 47 h");
    expect(textoEspera(48)).toBe("há 2 dias");
    expect(textoEspera(100)).toBe("há 4 dias");
  });
});

describe("percentual", () => {
  it("arredonda e trata o zero", () => {
    expect(percentual(58, 71)).toBe(82);
    expect(percentual(0, 0)).toBeNull();
    expect(percentual(3, 3)).toBe(100);
  });
});
