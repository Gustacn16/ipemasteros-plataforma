import { beforeEach, describe, expect, it, vi } from "vitest";
import { ErroMeta } from "@/lib/meta-graph";

const banco = vi.hoisted(() => {
  type L = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const estado = {
    contatos: [] as L[],
    modelos: [] as L[],
    disparos: [] as L[],
    envios: [] as L[],
    config: null as L | null,
    chamadasPrisma: 0,
    /** Roda antes do próximo updateMany de disparo (outra transação entre a leitura e a escrita). */
    antesDeConcluir: null as null | (() => void),
  };
  const pausa = () => new Promise((r) => setTimeout(r, 0));
  const casa = (v: unknown, cond: unknown): boolean => {
    if (cond && typeof cond === "object" && !(cond instanceof Date)) {
      const c = cond as L;
      if ("in" in c) return (c.in as unknown[]).includes(v);
      if ("lt" in c) return v instanceof Date && v < c.lt;
      if ("lte" in c) return v instanceof Date && v <= c.lte;
      if ("gte" in c) return v instanceof Date && v >= c.gte;
    }
    return v === cond;
  };
  const onde = (linhas: L[], where: L = {}) =>
    linhas.filter((l) =>
      Object.entries(where).every(([k, c]) => {
        if (k === "envios") {
          // relação inversa do disparo: só `none`
          const nenhum = (c as L).none as L;
          return !estado.envios.some((e) => e.disparoId === l.id && Object.entries(nenhum).every(([k2, c2]) => casa(e[k2], c2)));
        }
        if (k === "disparo") {
          const d = estado.disparos.find((x) => x.id === l.disparoId);
          return !!d && Object.entries(c as L).every(([k2, c2]) => casa(d[k2], c2));
        }
        return casa(l[k] ?? null, c);
      }),
    );
  const conta = <T>(v: T) => {
    estado.chamadasPrisma++;
    return v;
  };
  const prisma = {
    envioOficial: {
      updateMany: async ({ where, data }: { where: L; data: L }) => {
        conta(0);
        await pausa();
        const alvo = onde(estado.envios, where);
        for (const e of alvo) Object.assign(e, data, { atualizadoEm: new Date() });
        return { count: alvo.length };
      },
      update: async ({ where, data }: { where: { id: string }; data: L }) => {
        conta(0);
        await pausa();
        const e = estado.envios.find((x) => x.id === where.id)!;
        Object.assign(e, data, { atualizadoEm: new Date() });
        return e;
      },
      count: async ({ where }: { where: L }) => conta(onde(estado.envios, where).length),
      findMany: async ({ where, take }: { where: L; take?: number }) => {
        conta(0);
        await pausa();
        const lista = onde(estado.envios, where)
          .map((e): L => {
            const disparo = estado.disparos.find((d) => d.id === e.disparoId)!;
            const modelo = estado.modelos.find((m) => m.id === disparo.modeloId)!;
            return {
              ...e,
              contato: estado.contatos.find((c) => c.id === e.contatoId),
              disparo: { ...disparo, modelo: { ...modelo, midia: modelo.midia ?? null } },
            };
          })
          .sort((a, b) => a.disparo.agendadoPara.getTime() - b.disparo.agendadoPara.getTime() || a.id.localeCompare(b.id));
        return take === undefined ? lista : lista.slice(0, take);
      },
    },
    disparoOficial: {
      updateMany: async ({ where, data }: { where: L; data: L }) => {
        conta(0);
        if (where.envios) {
          const antes = estado.antesDeConcluir;
          estado.antesDeConcluir = null;
          antes?.();
        }
        const alvo = onde(estado.disparos, where);
        for (const d of alvo) Object.assign(d, data);
        return { count: alvo.length };
      },
      findMany: async ({ where }: { where: L }) => conta(onde(estado.disparos, where)),
    },
    configuracaoWhatsapp: {
      findUnique: async () => conta(estado.config),
      upsert: async ({ create, update }: { create: L; update: L }) => {
        conta(0);
        estado.config = estado.config ? Object.assign(estado.config, update) : { ...create };
        return estado.config;
      },
    },
  };
  return { estado, prisma };
});

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({ prisma: banco.prisma }));
const sincronizarModelos = vi.hoisted(() => vi.fn(async () => ({ atualizados: 0 })));
vi.mock("./modelos", () => ({ sincronizarModelos }));

const { enviarLoteOficial, atualizarEstadoOficial, sincronizarOficialSeVencido } = await import("./envio");

const CONFIG = { token: "t", numeroId: "n", wabaId: "w" };
const AS_10H_SP = new Date("2026-12-09T13:00:00Z");
const AS_21H_SP = new Date("2026-12-10T00:00:00Z");

type Chamada = { para: string; nome: string; componentes: unknown[] };

function clienteFalso(opcoes: { erroNa?: number; erro?: Error } = {}) {
  const chamadas: Chamada[] = [];
  const cliente = {
    enviarModelo: async (para: string, modelo: { nome: string }, componentes: unknown[]) => {
      chamadas.push({ para, nome: modelo.nome, componentes });
      if (opcoes.erroNa === chamadas.length) throw opcoes.erro;
      return { wamid: `wamid.${chamadas.length}.${para}` };
    },
    estadoNumero: async () => ({ nome: "IPE", telefone: "+55 61 0000-0000", qualidade: "GREEN", limiteTier: "TIER_1K" }),
  };
  return { chamadas, cliente: cliente as never };
}

function semear(pendentes: number, extra: { descadastradoNo?: number; categoria?: string; semConsentimento?: boolean } = {}) {
  banco.estado.modelos.push({ id: "m1", nome: "aviso_aula", categoria: extra.categoria ?? "utilidade", cabecalho: "nenhum", situacao: "aprovado", midia: null });
  banco.estado.disparos.push({ id: "d1", modeloId: "m1", situacao: "aprovado", agendadoPara: new Date("2026-12-09T12:00:00Z") });
  for (let i = 1; i <= pendentes; i++) {
    banco.estado.contatos.push({ id: `c${i}`, telefone: `556199999000${i}`, descadastradoEm: i === extra.descadastradoNo ? new Date() : null, consentimentoMarketing: !extra.semConsentimento });
    banco.estado.envios.push({
      id: `e${i}`,
      disparoId: "d1",
      contatoId: `c${i}`,
      parametros: [`Pessoa ${i}`],
      situacao: "pendente",
      erro: null,
      wamid: null,
      enviadoEm: null,
      custoMicroUsd: 0,
      atualizadoEm: new Date(),
    });
  }
}

beforeEach(() => {
  banco.estado.contatos = [];
  banco.estado.modelos = [];
  banco.estado.disparos = [];
  banco.estado.envios = [];
  banco.estado.config = { id: "unica", precoUtilidadeMicroUsd: 6800, precoMarketingMicroUsd: 62500, estadoOficial: null, modelosSincronizadosEm: null };
  banco.estado.chamadasPrisma = 0;
  banco.estado.antesDeConcluir = null;
  delete process.env.WHATSAPP_OFICIAL_TOKEN;
  delete process.env.WHATSAPP_OFICIAL_NUMERO_ID;
  delete process.env.WHATSAPP_OFICIAL_WABA_ID;
});

describe("enviarLoteOficial", () => {
  it("sem config → configurada:false e o prisma não é chamado", async () => {
    const r = await enviarLoteOficial(AS_10H_SP);
    expect(r.configurada).toBe(false);
    expect(banco.estado.chamadasPrisma).toBe(0);
  });

  it("3 pendentes às 10h → 3 enviados com wamid e custo, e o disparo concluído", async () => {
    semear(3);
    const { chamadas, cliente } = clienteFalso();
    const r = await enviarLoteOficial(AS_10H_SP, { cliente, config: CONFIG });
    expect(r).toMatchObject({ configurada: true, enviados: 3, falhas: 0, foraDoHorario: false, limiteAtingido: false });
    expect(chamadas).toHaveLength(3);
    expect(chamadas[0]).toEqual({ para: "5561999990001", nome: "aviso_aula", componentes: [{ type: "body", parameters: [{ type: "text", text: "Pessoa 1" }] }] });
    for (const e of banco.estado.envios) {
      expect(e.situacao).toBe("enviado");
      expect(e.wamid).toMatch(/^wamid\./);
      expect(e.custoMicroUsd).toBe(6800);
      expect(e.enviadoEm).toEqual(AS_10H_SP);
    }
    expect(banco.estado.disparos[0]!.situacao).toBe("concluido");
  });

  it("usa o preço de marketing para modelo de marketing", async () => {
    semear(1, { categoria: "marketing" });
    const { cliente } = clienteFalso();
    await enviarLoteOficial(AS_10H_SP, { cliente, config: CONFIG });
    expect(banco.estado.envios[0]!.custoMicroUsd).toBe(62500);
  });

  it("às 21h → foraDoHorario e nenhum envio", async () => {
    semear(2);
    const { chamadas, cliente } = clienteFalso();
    const r = await enviarLoteOficial(AS_21H_SP, { cliente, config: CONFIG });
    expect(r.foraDoHorario).toBe(true);
    expect(chamadas).toHaveLength(0);
    expect(banco.estado.envios.every((e) => e.situacao === "pendente")).toBe(true);
  });

  it("tier 250 com 249 enviados nas últimas 24 h → envia 1", async () => {
    semear(3);
    banco.estado.config!.estadoOficial = { limiteTier: "TIER_250" };
    for (let i = 0; i < 249; i++) {
      banco.estado.envios.push({ id: `x${i}`, disparoId: "antigo", contatoId: "z", situacao: "entregue", enviadoEm: new Date(AS_10H_SP.getTime() - 60 * 60 * 1000) });
    }
    const { chamadas, cliente } = clienteFalso();
    const r = await enviarLoteOficial(AS_10H_SP, { cliente, config: CONFIG });
    expect(chamadas).toHaveLength(1);
    expect(r.enviados).toBe(1);
    expect(banco.estado.disparos[0]!.situacao).toBe("enviando");
  });

  it("limite já atingido → limiteAtingido e nenhum envio", async () => {
    semear(1);
    banco.estado.config!.estadoOficial = { limiteTier: "TIER_250" };
    for (let i = 0; i < 250; i++) {
      banco.estado.envios.push({ id: `x${i}`, disparoId: "antigo", contatoId: "z", situacao: "enviado", enviadoEm: new Date(AS_10H_SP.getTime() - 60 * 1000) });
    }
    const { chamadas, cliente } = clienteFalso();
    const r = await enviarLoteOficial(AS_10H_SP, { cliente, config: CONFIG });
    expect(r.limiteAtingido).toBe(true);
    expect(chamadas).toHaveLength(0);
  });

  it("envio preso em enviando há 11 min → falhou e não é reenviado", async () => {
    semear(1);
    Object.assign(banco.estado.envios[0]!, { situacao: "enviando", atualizadoEm: new Date(Date.now() - 11 * 60 * 1000) });
    banco.estado.disparos[0]!.situacao = "enviando";
    const { chamadas, cliente } = clienteFalso();
    const r = await enviarLoteOficial(AS_10H_SP, { cliente, config: CONFIG });
    expect(r.presos).toBe(1);
    expect(banco.estado.envios[0]).toMatchObject({ situacao: "falhou", erro: "A Meta não confirmou o envio." });
    expect(chamadas).toHaveLength(0);
    expect(banco.estado.disparos[0]!.situacao).toBe("concluido");
  });

  it("envio em enviando há 5 min não é mexido", async () => {
    semear(1);
    Object.assign(banco.estado.envios[0]!, { situacao: "enviando", atualizadoEm: new Date(Date.now() - 5 * 60 * 1000) });
    banco.estado.disparos[0]!.situacao = "enviando";
    const { chamadas, cliente } = clienteFalso();
    const r = await enviarLoteOficial(AS_10H_SP, { cliente, config: CONFIG });
    expect(r.presos).toBe(0);
    expect(banco.estado.envios[0]!.situacao).toBe("enviando");
    expect(chamadas).toHaveLength(0);
    expect(banco.estado.disparos[0]!.situacao).toBe("enviando");
  });

  it("erro 190 no 1º de 3 → 1º falhou, os outros pendentes e o lote para", async () => {
    semear(3);
    const { chamadas, cliente } = clienteFalso({ erroNa: 1, erro: new ErroMeta("O token da Meta venceu ou foi revogado.", 190) });
    const r = await enviarLoteOficial(AS_10H_SP, { cliente, config: CONFIG });
    expect(chamadas).toHaveLength(1);
    expect(r).toMatchObject({ enviados: 0, falhas: 1 });
    expect(banco.estado.envios.map((e) => e.situacao)).toEqual(["falhou", "pendente", "pendente"]);
    expect(banco.estado.envios[0]!.erro).toBe("O token da Meta venceu ou foi revogado.");
    expect(banco.estado.disparos[0]!.situacao).toBe("enviando");
  });

  it("erro comum no 1º de 2 → 1º falhou e o lote segue", async () => {
    semear(2);
    const { chamadas, cliente } = clienteFalso({ erroNa: 1, erro: new ErroMeta("Este número não tem WhatsApp.", 131026) });
    const r = await enviarLoteOficial(AS_10H_SP, { cliente, config: CONFIG });
    expect(chamadas).toHaveLength(2);
    expect(r).toMatchObject({ enviados: 1, falhas: 1 });
    expect(banco.estado.envios[0]).toMatchObject({ situacao: "falhou", erro: "Este número não tem WhatsApp." });
    expect(banco.estado.disparos[0]!.situacao).toBe("concluido");
  });

  it("contato descadastrado depois da aprovação → cancelado e sem chamada à Meta", async () => {
    semear(2, { descadastradoNo: 1 });
    const { chamadas, cliente } = clienteFalso();
    await enviarLoteOficial(AS_10H_SP, { cliente, config: CONFIG });
    expect(chamadas.map((c) => c.para)).toEqual(["5561999990002"]);
    expect(banco.estado.envios[0]).toMatchObject({ situacao: "cancelado", erro: "Descadastrado." });
  });

  it("modelo de marketing sem consentimento → cancelado sem chamar a Meta", async () => {
    semear(1, { categoria: "marketing", semConsentimento: true });
    const { chamadas, cliente } = clienteFalso();
    await enviarLoteOficial(AS_10H_SP, { cliente, config: CONFIG });
    expect(chamadas).toHaveLength(0);
    expect(banco.estado.envios[0]).toMatchObject({ situacao: "cancelado", erro: "Sem consentimento para marketing." });
  });

  it("modelo de utilidade sem consentimento de marketing → envia", async () => {
    semear(1, { categoria: "utilidade", semConsentimento: true });
    const { chamadas, cliente } = clienteFalso();
    await enviarLoteOficial(AS_10H_SP, { cliente, config: CONFIG });
    expect(chamadas).toHaveLength(1);
  });

  it("modelo que deixou de estar aprovado → cancelado sem chamar a Meta", async () => {
    semear(1);
    banco.estado.modelos[0]!.situacao = "pausado";
    const { chamadas, cliente } = clienteFalso();
    await enviarLoteOficial(AS_10H_SP, { cliente, config: CONFIG });
    expect(chamadas).toHaveLength(0);
    expect(banco.estado.envios[0]).toMatchObject({ situacao: "cancelado", erro: "O modelo não está mais aprovado na Meta." });
    expect(banco.estado.disparos[0]!.situacao).toBe("concluido");
  });

  it("modelo com imagem manda o link da mídia", async () => {
    const antes = process.env.BETTER_AUTH_URL;
    process.env.BETTER_AUTH_URL = "https://os.exemplo.com/";
    try {
      semear(1);
      Object.assign(banco.estado.modelos[0]!, { cabecalho: "imagem", midia: { nome: "a".repeat(32) } });
      const { chamadas, cliente } = clienteFalso();
      await enviarLoteOficial(AS_10H_SP, { cliente, config: CONFIG });
      expect(chamadas[0]!.componentes[0]).toEqual({
        type: "header",
        parameters: [{ type: "image", image: { link: `https://os.exemplo.com/api/whatsapp-oficial/midia/${"a".repeat(32)}` } }],
      });
    } finally {
      process.env.BETTER_AUTH_URL = antes;
    }
  });

  it("modelo com vídeo sem mídia → falhou sem chamar a Meta", async () => {
    semear(1);
    banco.estado.modelos[0]!.cabecalho = "video";
    const { chamadas, cliente } = clienteFalso();
    const r = await enviarLoteOficial(AS_10H_SP, { cliente, config: CONFIG });
    expect(chamadas).toHaveLength(0);
    expect(r.falhas).toBe(1);
    expect(banco.estado.envios[0]).toMatchObject({ situacao: "falhou", erro: "Mídia do modelo indisponível." });
  });

  it("disparo agendado para depois não sai", async () => {
    semear(1);
    banco.estado.disparos[0]!.agendadoPara = new Date(AS_10H_SP.getTime() + 60_000);
    const { chamadas, cliente } = clienteFalso();
    await enviarLoteOficial(AS_10H_SP, { cliente, config: CONFIG });
    expect(chamadas).toHaveLength(0);
    expect(banco.estado.disparos[0]!.situacao).toBe("aprovado");
  });

  it("dois lotes em paralelo sobre os mesmos 2 pendentes → 2 chamadas à Meta no total", async () => {
    semear(2);
    const { chamadas, cliente } = clienteFalso();
    const [a, b] = await Promise.all([
      enviarLoteOficial(AS_10H_SP, { cliente, config: CONFIG }),
      enviarLoteOficial(AS_10H_SP, { cliente, config: CONFIG }),
    ]);
    expect(chamadas).toHaveLength(2);
    expect(new Set(chamadas.map((c) => c.para)).size).toBe(2);
    expect(a.enviados + b.enviados).toBe(2);
  });
});

describe("conclusão atômica do disparo", () => {
  it("disparo que ganha um pendente entre a leitura e a escrita não é concluído", async () => {
    semear(1);
    const { cliente } = clienteFalso();
    banco.estado.antesDeConcluir = () =>
      banco.estado.envios.push({ id: "e9", disparoId: "d1", contatoId: "c1", parametros: [], situacao: "pendente", atualizadoEm: new Date() });
    await enviarLoteOficial(AS_10H_SP, { cliente, config: CONFIG });
    expect(banco.estado.disparos[0]!.situacao).toBe("enviando");
  });

  it("disparo cancelado entre a leitura e a escrita não é sobrescrito", async () => {
    semear(1);
    const { cliente } = clienteFalso();
    banco.estado.antesDeConcluir = () => (banco.estado.disparos[0]!.situacao = "cancelado");
    await enviarLoteOficial(AS_10H_SP, { cliente, config: CONFIG });
    expect(banco.estado.disparos[0]!.situacao).toBe("cancelado");
  });
});

describe("atualizarEstadoOficial", () => {
  it("grava o estado do número com lidoEm", async () => {
    const { cliente } = clienteFalso();
    await atualizarEstadoOficial(AS_10H_SP, { cliente, config: CONFIG });
    expect(banco.estado.config!.estadoOficial).toEqual({
      nome: "IPE",
      telefone: "+55 61 0000-0000",
      qualidade: "GREEN",
      limiteTier: "TIER_1K",
      lidoEm: AS_10H_SP.toISOString(),
    });
  });

  it("nunca lança", async () => {
    const cliente = { estadoNumero: async () => { throw new ErroMeta("x", 190); } } as never;
    await expect(atualizarEstadoOficial(AS_10H_SP, { cliente, config: CONFIG })).resolves.toBeUndefined();
  });
});

describe("sincronizarOficialSeVencido", () => {
  beforeEach(() => {
    sincronizarModelos.mockClear();
    process.env.WHATSAPP_OFICIAL_TOKEN = "t";
    process.env.WHATSAPP_OFICIAL_NUMERO_ID = "n";
    process.env.WHATSAPP_OFICIAL_WABA_ID = "w";
  });

  it("sem config não faz nada", async () => {
    delete process.env.WHATSAPP_OFICIAL_TOKEN;
    expect(await sincronizarOficialSeVencido(AS_10H_SP)).toEqual({ sincronizou: false });
    expect(sincronizarModelos).not.toHaveBeenCalled();
    expect(banco.estado.chamadasPrisma).toBe(0);
  });

  it("sincronizado há menos de 1 h não sincroniza", async () => {
    banco.estado.config!.modelosSincronizadosEm = new Date(AS_10H_SP.getTime() - 30 * 60 * 1000);
    expect(await sincronizarOficialSeVencido(AS_10H_SP, { cliente: clienteFalso().cliente })).toEqual({ sincronizou: false });
    expect(sincronizarModelos).not.toHaveBeenCalled();
  });

  it("nunca sincronizado ou há mais de 1 h → sincroniza", async () => {
    const { cliente } = clienteFalso();
    expect(await sincronizarOficialSeVencido(AS_10H_SP, { cliente })).toEqual({ sincronizou: true });
    expect(banco.estado.config!.estadoOficial).toMatchObject({ limiteTier: "TIER_1K" });
    banco.estado.config!.modelosSincronizadosEm = new Date(AS_10H_SP.getTime() - 61 * 60 * 1000);
    expect(await sincronizarOficialSeVencido(AS_10H_SP, { cliente })).toEqual({ sincronizou: true });
    expect(sincronizarModelos).toHaveBeenCalledTimes(2);
  });

  it("falha na sincronização não lança", async () => {
    sincronizarModelos.mockRejectedValueOnce(new Error("x"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { cliente } = clienteFalso();
    await expect(sincronizarOficialSeVencido(AS_10H_SP, { cliente })).resolves.toEqual({ sincronizou: false });
    expect(banco.estado.config!.estadoOficial).toMatchObject({ limiteTier: "TIER_1K" });
  });
});
