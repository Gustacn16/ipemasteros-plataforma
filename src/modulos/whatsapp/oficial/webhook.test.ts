import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@/generated/prisma/client";
import { LIMITE_PADRAO_MICRO_USD, MODELO_PADRAO } from "../servicos/configuracao";

type Linha = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const banco = vi.hoisted(() => {
  const e = {
    envios: [] as Record<string, any>[], // eslint-disable-line @typescript-eslint/no-explicit-any
    contatos: [] as Record<string, any>[], // eslint-disable-line @typescript-eslint/no-explicit-any
    respostas: [] as Record<string, any>[], // eslint-disable-line @typescript-eslint/no-explicit-any
    modelos: [] as Record<string, any>[], // eslint-disable-line @typescript-eslint/no-explicit-any
    disparos: [] as Record<string, any>[], // eslint-disable-line @typescript-eslint/no-explicit-any
    config: null as Record<string, any> | null, // eslint-disable-line @typescript-eslint/no-explicit-any
    seq: 0,
    falharUpdateManyUmaVez: false,
    contatoCriadoPorOutro: false,
    /** Roda antes do próximo updateMany de disparo (simula outra transação entre a leitura e a escrita). */
    antesDeConcluir: null as null | (() => void),
    /** wamids cujo status lança (simula falha do banco num item). */
    statusQueFalham: [] as string[],
  };
  const casa = (l: Linha, where: Linha): boolean =>
    Object.entries(where).every(([k, v]) => {
      if (v && typeof v === "object" && !(v instanceof Date)) {
        if ("in" in v) return v.in.includes(l[k]);
        if ("gte" in v) return l[k] >= v.gte;
      }
      return l[k] === v;
    });
  const prisma = {
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma),
    // Só a leitura travada do contato (SELECT … FOR UPDATE) usa SQL cru.
    $queryRaw: async (_sql: unknown, id: string) => {
      const c = e.contatos.find((x) => x.id === id);
      return c ? [{ etapaCrm: c.etapaCrm ?? null, descadastradoEm: c.descadastradoEm ?? null, ultimaRespostaEm: c.ultimaRespostaEm ?? null }] : [];
    },
    envioOficial: {
      findUnique: async ({ where }: { where: Linha }) => {
        if (where.wamid && e.statusQueFalham.includes(where.wamid)) throw new Error("banco fora");
        return e.envios.find((x) => casa(x, where)) ?? null;
      },
      findFirst: async ({ where }: { where: Linha }) =>
        [...e.envios].filter((x) => casa(x, where)).sort((a, b) => +(b.enviadoEm ?? 0) - +(a.enviadoEm ?? 0))[0] ?? null,
      update: async ({ where, data }: { where: Linha; data: Linha }) => {
        const x = e.envios.find((y) => y.id === where.id)!;
        Object.assign(x, data);
        return x;
      },
      updateMany: async ({ where, data }: { where: Linha; data: Linha }) => {
        if (e.falharUpdateManyUmaVez && where.id) {
          e.falharUpdateManyUmaVez = false;
          // outro webhook gravou "lido" entre a leitura e a escrita
          const alvo = e.envios.find((x) => x.id === where.id)!;
          alvo.situacao = "lido";
          return { count: 0 };
        }
        const xs = e.envios.filter((x) => casa(x, where));
        xs.forEach((x) => Object.assign(x, data));
        return { count: xs.length };
      },
      count: async ({ where }: { where: Linha }) => e.envios.filter((x) => casa(x, where)).length,
    },
    contatoOficial: {
      findUnique: async ({ where }: { where: Linha }) => e.contatos.find((x) => casa(x, where)) ?? null,
      create: async ({ data }: { data: Linha }) => {
        if (e.contatoCriadoPorOutro) {
          e.contatoCriadoPorOutro = false;
          e.contatos.push({ id: "cX", descadastradoEm: null, motivoDescadastro: null, ...data });
          throw new Prisma.PrismaClientKnownRequestError("dup", { code: "P2002", clientVersion: "x" });
        }
        const c = { id: `c${++e.seq}`, descadastradoEm: null, motivoDescadastro: null, ...data };
        e.contatos.push(c);
        return c;
      },
      update: async ({ where, data }: { where: Linha; data: Linha }) => {
        const x = e.contatos.find((y) => y.id === where.id)!;
        Object.assign(x, data);
        return x;
      },
    },
    respostaOficial: {
      create: async ({ data }: { data: Linha }) => {
        if (e.respostas.some((r) => r.wamid === data.wamid)) {
          throw new Prisma.PrismaClientKnownRequestError("dup", { code: "P2002", clientVersion: "x" });
        }
        const r = { id: `r${++e.seq}`, ...data };
        e.respostas.push(r);
        return r;
      },
    },
    modeloOficial: {
      findUnique: async ({ where }: { where: Linha }) => {
        const x = e.modelos.find((y) => casa(y, where));
        return x ? { ...x } : null; // cópia, como o prisma real
      },
      update: async ({ where, data }: { where: Linha; data: Linha }) => {
        const x = e.modelos.find((y) => y.id === where.id)!;
        Object.assign(x, data);
        return x;
      },
    },
    disparoOficial: {
      findMany: async ({ where }: { where: Linha }) => e.disparos.filter((x) => casa(x, where)).map((x) => ({ ...x })),
      updateMany: async ({ where, data }: { where: Linha; data: Linha }) => {
        e.antesDeConcluir?.();
        e.antesDeConcluir = null;
        const { envios, ...resto } = where;
        const xs = e.disparos.filter(
          (x) => casa(x, resto) && (!envios?.none || !e.envios.some((y) => y.disparoId === x.id && casa(y, envios.none))),
        );
        xs.forEach((x) => Object.assign(x, data));
        return { count: xs.length };
      },
      update: async ({ where, data }: { where: Linha; data: Linha }) => {
        const x = e.disparos.find((y) => y.id === where.id)!;
        Object.assign(x, data);
        return x;
      },
    },
    configuracaoWhatsapp: {
      findUnique: async () => e.config,
      upsert: async ({ create, update }: { create: Linha; update: Linha }) => {
        e.config = e.config ? Object.assign(e.config, update) : { ...create };
        return e.config;
      },
    },
  };
  return { e, prisma };
});

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({ prisma: banco.prisma }));

import { aplicarSituacaoModelo, assinaturaValida, ErroWebhook, processarWebhook, verificarAssinatura } from "./webhook";

const agora = new Date("2026-12-10T15:00:00Z");

function status(wamid: string, st: string, extra: Linha = {}) {
  return { entry: [{ changes: [{ field: "messages", value: { statuses: [{ id: wamid, status: st, timestamp: "1765378800", ...extra }] } }] }] };
}
function mensagem(m: Linha, nome = "Ana") {
  return {
    entry: [
      {
        changes: [
          { field: "messages", value: { contacts: [{ profile: { name: nome }, wa_id: m.from }], messages: [{ timestamp: "1765378800", ...m }] } },
        ],
      },
    ],
  };
}
function modeloStatus(id: string, event: string, reason?: string) {
  return { entry: [{ changes: [{ field: "message_template_status_update", value: { event, message_template_id: id, reason } }] }] };
}

beforeEach(() => {
  const e = banco.e;
  e.envios = [];
  e.contatos = [];
  e.respostas = [];
  e.modelos = [];
  e.disparos = [];
  e.config = null;
  e.seq = 0;
  e.falharUpdateManyUmaVez = false;
  e.contatoCriadoPorOutro = false;
  e.antesDeConcluir = null;
  e.statusQueFalham = [];
});

describe("assinaturas", () => {
  const corpo = '{"a":1}';
  const hmac = "sha256=" + createHmac("sha256", "seg").update(corpo).digest("hex");
  it("aceita o HMAC certo", () => expect(assinaturaValida(corpo, hmac, "seg")).toBe(true));
  it("recusa um byte trocado", () => {
    const ruim = hmac.slice(0, -1) + (hmac.endsWith("0") ? "1" : "0");
    expect(assinaturaValida(corpo, ruim, "seg")).toBe(false);
  });
  it("recusa tamanho diferente", () => expect(assinaturaValida(corpo, hmac + "aa", "seg")).toBe(false));
  it("recusa sem segredo ou sem cabeçalho", () => {
    expect(assinaturaValida(corpo, hmac, undefined)).toBe(false);
    expect(assinaturaValida(corpo, null, "seg")).toBe(false);
  });
  it("verificação devolve o challenge só com o token certo", () => {
    const p = (t: string) => new URLSearchParams({ "hub.mode": "subscribe", "hub.verify_token": t, "hub.challenge": "123" });
    expect(verificarAssinatura(p("tok"), "tok")).toBe("123");
    expect(verificarAssinatura(p("outro"), "tok")).toBeNull();
    expect(verificarAssinatura(p("tok"), undefined)).toBeNull();
  });
});

describe("status de envio", () => {
  beforeEach(() => {
    banco.e.envios.push({ id: "e1", wamid: "w1", situacao: "enviado", contatoId: "c0", disparoId: "d1", erro: null, entregueEm: null, lidoEm: null });
  });
  it("delivered e depois sent fica entregue", async () => {
    await processarWebhook(status("w1", "delivered"), agora);
    await processarWebhook(status("w1", "sent"), agora);
    expect(banco.e.envios[0].situacao).toBe("entregue");
    expect(banco.e.envios[0].entregueEm).toEqual(new Date(1765378800 * 1000));
  });
  it("read vira lido com lidoEm", async () => {
    await processarWebhook(status("w1", "read"), agora);
    expect(banco.e.envios[0].situacao).toBe("lido");
    expect(banco.e.envios[0].lidoEm).toBeInstanceOf(Date);
  });
  it("failed 131026 traduz o erro", async () => {
    await processarWebhook(status("w1", "failed", { errors: [{ code: 131026, title: "x" }] }), agora);
    expect(banco.e.envios[0].situacao).toBe("falhou");
    expect(banco.e.envios[0].erro).toBe("Este número não tem WhatsApp.");
  });
  it("estado mudou entre leitura e escrita: não regride", async () => {
    banco.e.falharUpdateManyUmaVez = true;
    await processarWebhook(status("w1", "delivered"), agora);
    expect(banco.e.envios[0].situacao).toBe("lido");
  });
  it("wamid desconhecido é ignorado", async () => {
    const r = await processarWebhook(status("zzz", "read"), agora);
    expect(r.status).toBe(200);
  });
});

describe("mensagens recebidas", () => {
  it("Sair de telefone sem contato cria o contato e descadastra", async () => {
    const r = await processarWebhook(mensagem({ from: "5562991234567", id: "m1", type: "text", text: { body: "Sair" } }), agora);
    expect(banco.e.contatos).toHaveLength(1);
    expect(banco.e.contatos[0]).toMatchObject({ telefone: "5562991234567", nome: "Ana", origem: "manual", motivoDescadastro: "resposta" });
    expect(banco.e.contatos[0].descadastradoEm).toBeInstanceOf(Date);
    expect(banco.e.respostas[0].descadastrou).toBe(true);
    expect(r.descadastros).toBe(1);
    expect(r.respostas).toBe(1);
  });
  it("Sair de contato existente cancela o envio pendente", async () => {
    banco.e.contatos.push({ id: "c9", telefone: "5562991234567", nome: "Beto", descadastradoEm: null });
    banco.e.envios.push({ id: "e5", contatoId: "c9", disparoId: "d1", situacao: "pendente", erro: null, wamid: null });
    await processarWebhook(mensagem({ from: "5562991234567", id: "m2", type: "text", text: { body: "sair" } }), agora);
    expect(banco.e.envios[0]).toMatchObject({ situacao: "cancelado", erro: "Descadastrado." });
  });
  it("reentrega de Sair com a resposta já gravada ainda descadastra", async () => {
    banco.e.contatos.push({ id: "c9", telefone: "5562991234567", nome: "Beto", descadastradoEm: null });
    banco.e.envios.push({ id: "e5", contatoId: "c9", disparoId: "d1", situacao: "pendente", erro: null, wamid: null });
    banco.e.respostas.push({ id: "r0", wamid: "m8", contatoId: "c9", texto: "Sair", descadastrou: true });
    await processarWebhook(mensagem({ from: "5562991234567", id: "m8", type: "text", text: { body: "Sair" } }), agora);
    expect(banco.e.contatos[0].descadastradoEm).toBeInstanceOf(Date);
    expect(banco.e.envios[0].situacao).toBe("cancelado");
    expect(banco.e.respostas).toHaveLength(1);
  });
  it("não sobrescreve descadastradoEm existente", async () => {
    const antes = new Date("2026-01-01T00:00:00Z");
    banco.e.contatos.push({ id: "c9", telefone: "5562991234567", nome: "Beto", descadastradoEm: antes });
    await processarWebhook(mensagem({ from: "5562991234567", id: "m9", type: "text", text: { body: "Sair" } }), agora);
    expect(banco.e.contatos[0].descadastradoEm).toEqual(antes);
  });
  it("criação concorrente do contato (P2002) segue com o existente", async () => {
    banco.e.contatoCriadoPorOutro = true;
    await processarWebhook(mensagem({ from: "5562991234567", id: "m10", type: "text", text: { body: "oi" } }), agora);
    expect(banco.e.contatos).toHaveLength(1);
    expect(banco.e.respostas[0].contatoId).toBe("cX");
  });
  it("a mesma mensagem duas vezes gera uma resposta", async () => {
    const m = mensagem({ from: "5562991234567", id: "m3", type: "text", text: { body: "oi" } });
    await processarWebhook(m, agora);
    await processarWebhook(m, agora);
    expect(banco.e.respostas).toHaveLength(1);
  });
  it("context.id liga ao envio", async () => {
    banco.e.contatos.push({ id: "c9", telefone: "5562991234567", nome: "Beto", descadastradoEm: null });
    banco.e.envios.push({ id: "e7", contatoId: "c9", disparoId: "d1", situacao: "entregue", wamid: "wX", enviadoEm: new Date("2026-12-01T00:00:00Z") });
    await processarWebhook(mensagem({ from: "5562991234567", id: "m4", type: "text", text: { body: "obrigado" }, context: { id: "wX" } }), agora);
    expect(banco.e.respostas[0].envioId).toBe("e7");
  });
  it("sem context liga ao último envio das 72 h", async () => {
    banco.e.contatos.push({ id: "c9", telefone: "5562991234567", nome: "Beto", descadastradoEm: null });
    banco.e.envios.push({ id: "e8", contatoId: "c9", disparoId: "d1", situacao: "entregue", wamid: "wY", enviadoEm: new Date("2026-12-09T15:00:00Z") });
    await processarWebhook(mensagem({ from: "5562991234567", id: "m5", type: "text", text: { body: "oi" } }), agora);
    expect(banco.e.respostas[0].envioId).toBe("e8");
  });
  it("texto de botão e mídia", async () => {
    await processarWebhook(mensagem({ from: "5562991234567", id: "m6", type: "button", button: { text: "Quero" } }), agora);
    await processarWebhook(mensagem({ from: "5562991234567", id: "m7", type: "image" }), agora);
    expect(banco.e.respostas.map((r) => r.texto)).toEqual(["Quero", "[mídia]"]);
  });
});

describe("etapa do CRM", () => {
  const msg = (id: string, corpo: string) => mensagem({ from: "5562991234567", id, type: "text", text: { body: corpo } });
  const quando = new Date(1765378800 * 1000);
  it("primeira resposta grava etapa nova e ultimaRespostaEm", async () => {
    await processarWebhook(msg("m1", "oi"), agora);
    expect(banco.e.contatos[0]).toMatchObject({ etapaCrm: "nova", ultimaRespostaEm: quando });
  });
  it("contato resolvida volta para nova", async () => {
    banco.e.contatos.push({ id: "c9", telefone: "5562991234567", nome: "B", descadastradoEm: null, etapaCrm: "resolvida", ultimaRespostaEm: null });
    await processarWebhook(msg("m2", "oi"), agora);
    expect(banco.e.contatos[0].etapaCrm).toBe("nova");
  });
  it("Sair vira saiu", async () => {
    await processarWebhook(msg("m3", "Sair"), agora);
    expect(banco.e.contatos[0].etapaCrm).toBe("saiu");
  });
  it("Sair e depois oi continua saiu", async () => {
    await processarWebhook(msg("m4", "Sair"), agora);
    await processarWebhook(msg("m5", "oi"), agora);
    expect(banco.e.contatos[0].etapaCrm).toBe("saiu");
  });
  it("sem etapa e já descadastrado por outro meio → saiu", async () => {
    banco.e.contatos.push({ id: "c9", telefone: "5562991234567", nome: "B", descadastradoEm: new Date("2026-01-01T00:00:00Z"), etapaCrm: null, ultimaRespostaEm: null });
    await processarWebhook(msg("m8", "oi"), agora);
    expect(banco.e.contatos[0].etapaCrm).toBe("saiu");
  });
  it("lê a etapa dentro da transação, não a lida antes (operador moveu o cartão no meio)", async () => {
    banco.e.contatos.push({ id: "c9", telefone: "5562991234567", nome: "B", descadastradoEm: null, etapaCrm: "nova", ultimaRespostaEm: null });
    const original = banco.prisma.respostaOficial.create;
    banco.prisma.respostaOficial.create = async (a: { data: Linha }) => {
      banco.e.contatos[0].etapaCrm = "em_atendimento"; // mudança concorrente após a leitura inicial
      return original(a);
    };
    try {
      await processarWebhook(msg("m9", "oi"), agora);
    } finally {
      banco.prisma.respostaOficial.create = original;
    }
    expect(banco.e.contatos[0].etapaCrm).toBe("em_atendimento");
  });
  it("ultimaRespostaEm nunca recua", async () => {
    const depois = new Date("2027-01-01T00:00:00Z");
    banco.e.contatos.push({ id: "c9", telefone: "5562991234567", nome: "B", descadastradoEm: null, etapaCrm: "nova", ultimaRespostaEm: depois });
    await processarWebhook(msg("m6", "oi"), agora);
    expect(banco.e.contatos[0].ultimaRespostaEm).toEqual(depois);
  });
  it("reentrega (mesmo wamid) não atualiza a etapa de novo", async () => {
    await processarWebhook(msg("m7", "oi"), agora);
    banco.e.contatos[0].etapaCrm = "em_atendimento";
    banco.e.contatos[0].ultimaRespostaEm = new Date("2020-01-01T00:00:00Z");
    await processarWebhook(msg("m7", "oi"), agora);
    expect(banco.e.contatos[0]).toMatchObject({ etapaCrm: "em_atendimento", ultimaRespostaEm: new Date("2020-01-01T00:00:00Z") });
  });
});

describe("modelos", () => {
  beforeEach(() => {
    banco.e.modelos.push({ id: "mo1", metaId: "META1", situacao: "em_analise", motivo: null });
  });
  it("APPROVED vira aprovado", async () => {
    await processarWebhook(modeloStatus("META1", "APPROVED"), agora);
    expect(banco.e.modelos[0].situacao).toBe("aprovado");
  });
  it("REJECTED guarda o motivo", async () => {
    await processarWebhook(modeloStatus("META1", "REJECTED", "INVALID_FORMAT"), agora);
    expect(banco.e.modelos[0]).toMatchObject({ situacao: "recusado", motivo: "INVALID_FORMAT" });
  });
  it("PAUSED cancela os pendentes e conclui o disparo sem pendências", async () => {
    banco.e.modelos[0].situacao = "aprovado";
    banco.e.disparos.push({ id: "d1", modeloId: "mo1", situacao: "enviando" });
    banco.e.envios.push(
      { id: "a", disparoId: "d1", situacao: "pendente", erro: null },
      { id: "b", disparoId: "d1", situacao: "enviado", erro: null },
    );
    await processarWebhook(modeloStatus("META1", "PAUSED"), agora);
    expect(banco.e.modelos[0].situacao).toBe("pausado");
    expect(banco.e.envios[0]).toMatchObject({ situacao: "cancelado", erro: "O modelo não está mais aprovado na Meta." });
    expect(banco.e.envios[1].situacao).toBe("enviado");
    expect(banco.e.disparos[0].situacao).toBe("concluido");
  });
  it("disparo aprovado sem pendentes restantes também conclui", async () => {
    banco.e.modelos[0].situacao = "aprovado";
    banco.e.disparos.push({ id: "d1", modeloId: "mo1", situacao: "aprovado" });
    banco.e.envios.push({ id: "a", disparoId: "d1", situacao: "pendente", erro: null });
    await processarWebhook(modeloStatus("META1", "DISABLED"), agora);
    expect(banco.e.envios[0].situacao).toBe("cancelado");
    expect(banco.e.disparos[0].situacao).toBe("concluido");
  });
  it("disparo que ganhou um pendente entre a leitura e a escrita não é concluído", async () => {
    banco.e.modelos[0].situacao = "aprovado";
    banco.e.disparos.push({ id: "d1", modeloId: "mo1", situacao: "enviando" });
    banco.e.envios.push({ id: "a", disparoId: "d1", situacao: "enviado", erro: null });
    banco.e.antesDeConcluir = () => banco.e.envios.push({ id: "b", disparoId: "d1", situacao: "pendente", erro: null });
    await aplicarSituacaoModelo("mo1", "pausado", null);
    expect(banco.e.disparos[0].situacao).toBe("enviando");
  });
  it("disparo cancelado entre a leitura e a escrita não é sobrescrito", async () => {
    banco.e.modelos[0].situacao = "aprovado";
    banco.e.disparos.push({ id: "d1", modeloId: "mo1", situacao: "enviando" });
    banco.e.antesDeConcluir = () => (banco.e.disparos[0].situacao = "cancelado");
    await aplicarSituacaoModelo("mo1", "pausado", null);
    expect(banco.e.disparos[0].situacao).toBe("cancelado");
  });
  it("modelo em rascunho (sendo corrigido) ignora o aviso da Meta", async () => {
    Object.assign(banco.e.modelos[0], { situacao: "rascunho" });
    const r = await processarWebhook(modeloStatus("META1", "REJECTED", "INVALID_FORMAT"), agora);
    expect(r.modelos).toBe(0);
    expect(banco.e.modelos[0]).toMatchObject({ situacao: "rascunho", motivo: null });
  });
  it("aplicarSituacaoModelo para aprovado não cancela nada", async () => {
    banco.e.disparos.push({ id: "d1", modeloId: "mo1", situacao: "enviando" });
    banco.e.envios.push({ id: "a", disparoId: "d1", situacao: "pendente", erro: null });
    await aplicarSituacaoModelo("mo1", "aprovado", null);
    expect(banco.e.envios[0].situacao).toBe("pendente");
  });
});

describe("falha num item", () => {
  it("um status que lança não impede os outros, e no fim lança ErroWebhook", async () => {
    banco.e.envios.push(
      { id: "e1", wamid: "w1", situacao: "enviado", entregueEm: null },
      { id: "e2", wamid: "w2", situacao: "enviado", entregueEm: null },
    );
    banco.e.statusQueFalham = ["w1"];
    const corpo = {
      entry: [
        { changes: [{ field: "messages", value: { statuses: [{ id: "w1", status: "delivered" }] } }] },
        { changes: [{ field: "messages", value: { statuses: [{ id: "w2", status: "delivered" }] } }] },
      ],
    };
    const erro = await processarWebhook(corpo, agora).catch((e) => e);
    expect(erro).toBeInstanceOf(ErroWebhook);
    expect(erro.falhas).toBe(1);
    expect(banco.e.envios[1].situacao).toBe("entregue");
  });
});

describe("qualidade do número", () => {
  it("mescla qualidade e limiteTier no estadoOficial", async () => {
    banco.e.config = { id: "unica", estadoOficial: { nome: "IPE", telefone: "1" } };
    await processarWebhook(
      { entry: [{ changes: [{ field: "phone_number_quality_update", value: { event: "UPGRADE", current_limit: "TIER_1K" } }] }] },
      agora,
    );
    expect(banco.e.config!.estadoOficial).toMatchObject({ nome: "IPE", limiteTier: "TIER_1K" });
  });
  it("sem configuração cria com o modelo e o limite padrão", async () => {
    await processarWebhook({ entry: [{ changes: [{ field: "phone_number_quality_update", value: { event: "FLAGGED" } }] }] }, agora);
    expect(banco.e.config).toMatchObject({ modelo: MODELO_PADRAO, limiteMensalMicroUsd: LIMITE_PADRAO_MICRO_USD, estadoOficial: { qualidade: "RED" } });
  });
});
