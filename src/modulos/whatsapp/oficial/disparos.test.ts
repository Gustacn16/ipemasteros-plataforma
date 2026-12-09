import { beforeEach, describe, expect, it, vi } from "vitest";
import { ErroNegocio } from "@/lib/erros";
import { ErroPermissao } from "@/lib/permissoes";
import type { UsuarioAtual } from "@/lib/sessao";

type Linha = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const banco = vi.hoisted(() => {
  type L = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const estado = {
    alunos: [] as L[],
    vendas: [] as L[],
    turmas: [] as L[],
    matriculas: [] as L[],
    contatos: [] as L[],
    modelos: [] as L[],
    disparos: [] as L[],
    envios: [] as L[],
    respostas: [] as L[],
    auditorias: [] as L[],
    config: null as L | null,
    seq: 0,
    forcarCorrida: false,
  };
  const casa = (v: unknown, cond: unknown): boolean => {
    if (cond instanceof Date && v instanceof Date) return cond.getTime() === v.getTime();
    if (cond && typeof cond === "object" && "in" in (cond as L)) return (cond as { in: unknown[] }).in.includes(v);
    if (cond && typeof cond === "object" && "not" in (cond as L)) return v !== (cond as { not: unknown }).not;
    return v === cond;
  };
  const onde = (linhas: L[], where: L = {}) => linhas.filter((l) => Object.entries(where).every(([k, c]) => casa(l[k] ?? null, c)));
  const prisma = {
    aluno: { findMany: async ({ where }: { where: L }) => onde(estado.alunos, where) },
    venda: { findMany: async ({ where }: { where: L }) => onde(estado.vendas, where) },
    matricula: {
      findMany: async ({ where }: { where: L }) =>
        onde(estado.matriculas, where).map((m) => ({
          ...m,
          turma: estado.turmas.find((t) => t.id === m.turmaId) ?? null,
          aluno: estado.alunos.find((a) => a.id === m.alunoId) ?? null,
        })),
    },
    contatoOficial: {
      findMany: async ({ where }: { where: L }) => onde(estado.contatos, where),
      createMany: async ({ data }: { data: L[] }) => {
        for (const d of data) {
          if (estado.contatos.some((c) => c.telefone === d.telefone)) continue;
          estado.contatos.push({ id: `c${++estado.seq}`, alunoId: null, descadastradoEm: null, consentimentoMarketing: false, ...d });
        }
      },
      update: async ({ where, data }: { where: { id: string }; data: L }) => {
        Object.assign(estado.contatos.find((c) => c.id === where.id)!, data);
      },
    },
    modeloOficial: { findUnique: async ({ where }: { where: { id: string } }) => estado.modelos.find((m) => m.id === where.id) ?? null },
    disparoOficial: {
      create: async ({ data }: { data: L }) => {
        const d = { id: `d${++estado.seq}`, situacao: "rascunho", custoEstimadoMicroUsd: 0, aprovadoPorId: null, aprovadoEm: null, atualizadoEm: new Date(0), ...data };
        estado.disparos.push(d);
        return d;
      },
      findUnique: async ({ where }: { where: { id: string } }) => estado.disparos.find((d) => d.id === where.id) ?? null,
      findMany: async () => estado.disparos.map((d) => ({ ...d, modelo: estado.modelos.find((m) => m.id === d.modeloId) })),
      updateMany: async ({ where, data }: { where: L; data: L }) => {
        if (estado.forcarCorrida) return { count: 0 };
        const alvo = onde(estado.disparos, where);
        for (const d of alvo) Object.assign(d, data);
        return { count: alvo.length };
      },
    },
    envioOficial: {
      createMany: async ({ data, skipDuplicates }: { data: L[]; skipDuplicates?: boolean }) => {
        let count = 0;
        for (const d of data) {
          if (estado.envios.some((e) => e.disparoId === d.disparoId && e.contatoId === d.contatoId)) {
            if (skipDuplicates) continue;
            throw new Error("duplicado");
          }
          estado.envios.push({ id: `e${++estado.seq}`, situacao: "pendente", erro: null, tentativas: 0, custoMicroUsd: 0, enviadoEm: null, lidoEm: null, ...d });
          count++;
        }
        return { count };
      },
      updateMany: async ({ where, data }: { where: L; data: L }) => {
        const alvo = onde(estado.envios, where);
        for (const e of alvo) {
          for (const [k, v] of Object.entries(data)) {
            e[k] = v && typeof v === "object" && "increment" in (v as L) ? (e[k] ?? 0) + (v as { increment: number }).increment : v;
          }
        }
        return { count: alvo.length };
      },
      findMany: async ({ where }: { where: L }) =>
        onde(estado.envios, where).map((e) => ({
          ...e,
          contato: estado.contatos.find((c) => c.id === e.contatoId),
          respostas: estado.respostas.filter((r) => r.envioId === e.id),
        })),
      count: async ({ where }: { where: { situacao: { in: string[] }; disparo: { situacao: { in: string[] }; modelo: { categoria: string } } } }) =>
        estado.envios.filter((e) => {
          const dp = estado.disparos.find((x) => x.id === e.disparoId);
          const m = dp && estado.modelos.find((x) => x.id === dp.modeloId);
          return where.situacao.in.includes(e.situacao) && !!dp && where.disparo.situacao.in.includes(dp.situacao) && m?.categoria === where.disparo.modelo.categoria;
        }).length,
      groupBy: async () => {
        const mapa = new Map<string, L>();
        for (const e of estado.envios) {
          const k = `${e.disparoId}|${e.situacao}`;
          const atual = mapa.get(k) ?? { disparoId: e.disparoId, situacao: e.situacao, _count: { _all: 0 } };
          atual._count._all++;
          mapa.set(k, atual);
        }
        return [...mapa.values()];
      },
      aggregate: async ({ where }: { where: { enviadoEm: { gte: Date; lt: Date } } }) => ({
        _sum: {
          custoMicroUsd: estado.envios
            .filter((e) => e.enviadoEm && e.enviadoEm >= where.enviadoEm.gte && e.enviadoEm < where.enviadoEm.lt)
            .reduce((s, e) => s + e.custoMicroUsd, 0),
        },
      }),
    },
    configuracaoWhatsapp: { findUnique: async () => estado.config },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma),
  };
  return { estado, prisma };
});

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({ prisma: banco.prisma }));
vi.mock("@/lib/auditoria", () => ({
  registrarAuditoria: async (dados: Linha) => {
    banco.estado.auditorias.push(dados);
  },
}));

const d = await import("./disparos");

const gestor = { id: "g1", papel: "gestor" } as UsuarioAtual;
const comercial = { id: "u1", papel: "comercial" } as UsuarioAtual;
const FUTURO = new Date("2099-01-01T12:00:00.000Z");

function aluno(id: string, nome: string, telefone: string | null) {
  banco.estado.alunos.push({ id, nome, telefone });
  banco.estado.matriculas.push({ id: `m${id}`, alunoId: id, turmaId: "t1", situacao: "ativa", vendaId: null, dataFormatura: null });
}
function disparo(extra: Linha = {}) {
  const x = {
    id: "d1", titulo: "Aviso", modeloId: "mod1", publico: { tipo: "turma", turmaId: "t1" },
    variaveis: { 1: { campo: "primeiro_nome" }, 2: { fixo: "Turma X" } },
    agendadoPara: FUTURO, situacao: "rascunho", custoEstimadoMicroUsd: 0, atualizadoEm: new Date(0), ...extra,
  };
  banco.estado.disparos.push(x);
  return x;
}

beforeEach(() => {
  const e = banco.estado;
  e.alunos = []; e.vendas = []; e.matriculas = []; e.contatos = []; e.disparos = []; e.envios = []; e.respostas = [];
  e.auditorias = []; e.config = null; e.seq = 0; e.forcarCorrida = false;
  e.turmas = [{ id: "t1", nome: "Turma Alfa" }];
  e.modelos = [{ id: "mod1", nome: "aviso", categoria: "utilidade", situacao: "aprovado", corpo: "Oi {{1}}, sua turma é {{2}}." }];
});

describe("valoresDasVariaveis", () => {
  it("primeiro nome e valor fixo", () => {
    const pessoa = { contatoId: "c1", nome: "Ana Souza", turma: null, dataFormatura: null };
    expect(d.valoresDasVariaveis({ 1: { campo: "primeiro_nome" }, 2: { fixo: "Turma X" } }, pessoa)).toEqual(["Ana", "Turma X"]);
  });
  it("data da formatura e turma, com os textos de reserva", () => {
    const vars = { 1: { campo: "data_formatura" as const }, 2: { campo: "turma" as const }, 3: { campo: "nome" as const } };
    expect(d.valoresDasVariaveis(vars, { contatoId: "c", nome: "Ana Souza", turma: "Alfa", dataFormatura: new Date("2026-07-05T00:00:00Z") })).toEqual(["05/07/2026", "Alfa", "Ana Souza"]);
    expect(d.valoresDasVariaveis(vars, { contatoId: "c", nome: "Ana", turma: null, dataFormatura: null })).toEqual(["a definir", "sua turma", "Ana"]);
  });
});

describe("resolverPublico", () => {
  it("turma: descadastrado e sem telefone ficam de fora e são contados", async () => {
    aluno("a1", "Ana Lima", "62991234567");
    aluno("a2", "Bia", "62981112222");
    aluno("a3", "Caio", null);
    banco.estado.contatos.push({ id: "k2", telefone: "5562981112222", nome: "Bia", origem: "aluno", alunoId: "a2", descadastradoEm: new Date(), consentimentoMarketing: false });
    banco.estado.matriculas.push({ id: "mx", alunoId: "a1", turmaId: "t2", situacao: "ativa", vendaId: null });
    const r = await d.resolverPublico({ tipo: "turma", turmaId: "t1" }, "utilidade");
    expect(r.pessoas).toHaveLength(1);
    expect(r.pessoas[0]).toMatchObject({ nome: "Ana Lima", turma: "Turma Alfa", dataFormatura: null });
    expect(r.fora).toEqual({ descadastrados: 1, invalidos: 1, repetidos: 0, semConsentimento: 0 });
  });

  it("turma: matrícula que não está ativa não entra", async () => {
    aluno("a1", "Ana", "62991234567");
    banco.estado.matriculas[0]!.situacao = "trancada";
    expect((await d.resolverPublico({ tipo: "turma", turmaId: "t1" }, "utilidade")).pessoas).toHaveLength(0);
  });

  it("marketing sem consentimento não entra", async () => {
    aluno("a1", "Ana", "62991234567");
    const r = await d.resolverPublico({ tipo: "turma", turmaId: "t1" }, "marketing");
    expect(r.pessoas).toHaveLength(0);
    expect(r.fora.semConsentimento).toBe(1);
    banco.estado.contatos[0]!.consentimentoMarketing = true;
    expect((await d.resolverPublico({ tipo: "turma", turmaId: "t1" }, "marketing")).pessoas).toHaveLength(1);
  });

  it("produto: compradores com turma e formatura da matrícula da venda; repetido por telefone conta uma vez", async () => {
    banco.estado.vendas.push(
      { id: "v1", produtoId: "p1", nomeCliente: "Davi Rocha", whatsappCliente: "5562971112222", excluidoEm: null },
      { id: "v2", produtoId: "p1", nomeCliente: "Davi de novo", whatsappCliente: "62971112222", excluidoEm: null },
      { id: "v3", produtoId: "p1", nomeCliente: "Sem número", whatsappCliente: "12", excluidoEm: null },
      { id: "v4", produtoId: "p1", nomeCliente: "Excluída", whatsappCliente: "62961112222", excluidoEm: new Date() },
      { id: "v5", produtoId: "p2", nomeCliente: "Outro produto", whatsappCliente: "62951112222", excluidoEm: null },
    );
    banco.estado.matriculas.push({ id: "mv", alunoId: "a9", turmaId: "t1", situacao: "ativa", vendaId: "v1", dataFormatura: new Date("2026-07-05T00:00:00Z") });
    const r = await d.resolverPublico({ tipo: "produto", produtoId: "p1" }, "utilidade");
    expect(r.pessoas).toHaveLength(1);
    expect(r.pessoas[0]).toMatchObject({ nome: "Davi Rocha", turma: "Turma Alfa" });
    expect(r.pessoas[0]!.dataFormatura?.toISOString().slice(0, 10)).toBe("2026-07-05");
    expect(r.fora).toMatchObject({ repetidos: 1, invalidos: 1 });
  });

  it("digitados: cria contato manual 'Contato de teste', conta repetidos e inválidos", async () => {
    const r = await d.resolverPublico({ tipo: "digitados", telefones: ["(62) 99123-4567", "5562991234567", "123"] }, "utilidade");
    expect(r.pessoas).toHaveLength(1);
    expect(r.fora).toMatchObject({ repetidos: 1, invalidos: 1 });
    expect(banco.estado.contatos).toHaveLength(1);
    expect(banco.estado.contatos[0]).toMatchObject({ telefone: "5562991234567", origem: "manual", nome: "Contato de teste" });
    expect(r.pessoas[0]!.nome).toBe("Contato de teste");
  });

  it("digitados: 21 números é erro com o limite 20", async () => {
    const telefones = Array.from({ length: 21 }, (_, i) => `6299123${String(1000 + i)}`);
    const erro = await d.resolverPublico({ tipo: "digitados", telefones }, "utilidade").catch((e) => e);
    expect(erro).toBeInstanceOf(ErroNegocio);
    expect(erro.message).toContain("20");
  });
});

describe("previaDisparo", () => {
  it("devolve pessoas, custo, gasto do mês e limite (padrões sem configuração)", async () => {
    aluno("a1", "Ana", "62991234567");
    aluno("a2", "Bia", "62981112222");
    banco.estado.contatos.push({ id: "z", telefone: "5511999999999", nome: "x", origem: "manual", alunoId: null, descadastradoEm: null });
    banco.estado.envios.push({ id: "ex", disparoId: "dx", contatoId: "z", situacao: "enviado", custoMicroUsd: 6800, enviadoEm: new Date() });
    const p = await d.previaDisparo(gestor, { modeloId: "mod1", publico: { tipo: "turma", turmaId: "t1" } });
    expect(p).toMatchObject({ pessoas: 2, custoEstimadoMicroUsd: 13600, gastoDoMesMicroUsd: 6800, comprometidoMicroUsd: 0, limiteMicroUsd: 50_000_000 });
  });
});

describe("salvarDisparo", () => {
  const dados = { titulo: " Aviso ", modeloId: "mod1", publico: { tipo: "turma", turmaId: "t1" }, variaveis: { 1: { campo: "primeiro_nome" }, 2: { fixo: "Alfa" } }, agendadoPara: "2030-01-01T09:00" };

  it("cria rascunho com horário de São Paulo e audita só contagem", async () => {
    aluno("a1", "Ana", "62991234567");
    const { id } = await d.salvarDisparo(gestor, dados);
    const x = banco.estado.disparos.find((y) => y.id === id)!;
    expect(x).toMatchObject({ titulo: "Aviso", situacao: "rascunho", criadoPorId: "g1" });
    expect(x.agendadoPara.toISOString()).toBe("2030-01-01T12:00:00.000Z");
    expect(banco.estado.auditorias[0]).toMatchObject({ acao: "whatsapp.oficial.disparo.criar", entidadeId: id, diff: { pessoas: 1 } });
  });

  it("exige uma variável por {{n}} do corpo, nem a mais nem a menos", async () => {
    await expect(d.salvarDisparo(gestor, { ...dados, variaveis: { 1: { campo: "nome" } } })).rejects.toBeInstanceOf(ErroNegocio);
    await expect(d.salvarDisparo(gestor, { ...dados, variaveis: { ...dados.variaveis, 3: { fixo: "x" } } })).rejects.toBeInstanceOf(ErroNegocio);
  });

  it("recusa data impossível e modelo inexistente", async () => {
    await expect(d.salvarDisparo(gestor, { ...dados, agendadoPara: "2030-02-31T09:00" })).rejects.toThrow();
    await expect(d.salvarDisparo(gestor, { ...dados, modeloId: "nao" })).rejects.toBeInstanceOf(ErroNegocio);
  });

  it("edita só em rascunho", async () => {
    disparo({ id: "d1", situacao: "aprovado" });
    await expect(d.salvarDisparo(gestor, { ...dados, id: "d1" })).rejects.toBeInstanceOf(ErroNegocio);
    banco.estado.disparos[0]!.situacao = "rascunho";
    await d.salvarDisparo(gestor, { ...dados, id: "d1", titulo: "Novo" });
    expect(banco.estado.disparos[0]!.titulo).toBe("Novo");
    expect(banco.estado.auditorias[0]).toMatchObject({ acao: "whatsapp.oficial.disparo.editar" });
  });
});

describe("aprovarDisparo", () => {
  it("cria 1 envio por pessoa, sem repetir telefone, com parâmetros e custo", async () => {
    aluno("a1", "Ana Lima", "62991234567");
    aluno("a2", "Bia Dias", "62981112222");
    banco.estado.vendas.push({ id: "v1", produtoId: "p1", nomeCliente: "Ana", whatsappCliente: "62991234567", excluidoEm: null });
    disparo();
    await d.aprovarDisparo(gestor, "d1");
    expect(banco.estado.envios.map((e) => e.parametros)).toEqual([["Ana", "Turma X"], ["Bia", "Turma X"]]);
    expect(new Set(banco.estado.envios.map((e) => e.contatoId)).size).toBe(2);
    expect(banco.estado.envios.every((e) => e.situacao === "pendente")).toBe(true);
    expect(banco.estado.disparos[0]).toMatchObject({ situacao: "aprovado", aprovadoPorId: "g1", custoEstimadoMicroUsd: 13600 });
    expect(banco.estado.auditorias[0]).toMatchObject({ acao: "whatsapp.oficial.disparo.aprovar", diff: { pessoas: 2 } });
  });

  it("modelo em análise é recusado", async () => {
    aluno("a1", "Ana", "62991234567");
    banco.estado.modelos[0]!.situacao = "em_analise";
    disparo();
    await expect(d.aprovarDisparo(gestor, "d1")).rejects.toBeInstanceOf(ErroNegocio);
    expect(banco.estado.disparos[0]!.situacao).toBe("rascunho");
  });

  it("custo acima do saldo do mês é recusado citando o limite", async () => {
    aluno("a1", "Ana", "62991234567");
    banco.estado.config = { precoUtilidadeMicroUsd: 6800, precoMarketingMicroUsd: 62500, limiteOficialMicroUsd: 10_000 };
    banco.estado.envios.push({ id: "ex", disparoId: "dx", contatoId: "z", situacao: "enviado", custoMicroUsd: 5000, enviadoEm: new Date() });
    disparo();
    const erro = await d.aprovarDisparo(gestor, "d1").catch((e) => e);
    expect(erro).toBeInstanceOf(ErroNegocio);
    expect(erro.message).toContain("limite do mês");
    expect(erro.message).toContain("US$ 0,01 de US$ 0,01");
  });

  it("dois disparos que cabem sozinhos mas não juntos: o segundo é recusado", async () => {
    aluno("a1", "Ana", "62991234567");
    aluno("a2", "Bia", "62981112222");
    banco.estado.config = { precoUtilidadeMicroUsd: 6800, precoMarketingMicroUsd: 62500, limiteOficialMicroUsd: 20_000 };
    disparo({ id: "d1" });
    disparo({ id: "d2" });
    await d.aprovarDisparo(gestor, "d1"); // 13.600 comprometidos
    const erro = await d.aprovarDisparo(gestor, "d2").catch((e) => e);
    expect(erro).toBeInstanceOf(ErroNegocio);
    expect(erro.message).toContain("limite do mês");
    expect(banco.estado.disparos[1]!.situacao).toBe("rascunho");
  });

  it("sem pessoas, ou agendado no passado, é recusado", async () => {
    disparo();
    await expect(d.aprovarDisparo(gestor, "d1")).rejects.toThrow(/ninguém|pessoa/i);
    aluno("a1", "Ana", "62991234567");
    banco.estado.disparos[0]!.agendadoPara = new Date("2020-01-01T12:00:00Z");
    await expect(d.aprovarDisparo(gestor, "d1")).rejects.toThrow(/passado|futuro/i);
  });

  it("corrida (claim sem linha) vira 'Este disparo já mudou'", async () => {
    aluno("a1", "Ana", "62991234567");
    disparo();
    banco.estado.forcarCorrida = true;
    await expect(d.aprovarDisparo(gestor, "d1")).rejects.toThrow("Este disparo já mudou. Atualize a página.");
    expect(banco.estado.envios).toHaveLength(0);
  });

  it("só aprova rascunho", async () => {
    disparo({ situacao: "aprovado" });
    await expect(d.aprovarDisparo(gestor, "d1")).rejects.toBeInstanceOf(ErroNegocio);
  });
});

describe("cancelarDisparo", () => {
  function envio(id: string, situacao: string, contatoId = id) {
    banco.estado.envios.push({ id, disparoId: "d1", contatoId, situacao, custoMicroUsd: 0 });
  }
  it("aprovado: cancela o disparo e os envios pendentes", async () => {
    disparo({ situacao: "aprovado" });
    envio("e1", "pendente");
    envio("e2", "enviado");
    await d.cancelarDisparo(gestor, "d1");
    expect(banco.estado.disparos[0]!.situacao).toBe("cancelado");
    expect(banco.estado.envios.map((e) => e.situacao)).toEqual(["cancelado", "enviado"]);
    expect(banco.estado.auditorias[0]).toMatchObject({ acao: "whatsapp.oficial.disparo.cancelar", diff: { pessoas: 1 } });
  });
  it("enviando: para os pendentes e fica cancelado (o que já saiu continua no relatório)", async () => {
    disparo({ situacao: "enviando" });
    envio("e1", "pendente");
    envio("e2", "enviado");
    await d.cancelarDisparo(gestor, "d1");
    expect(banco.estado.disparos[0]!.situacao).toBe("cancelado");
    expect(banco.estado.envios.map((e) => e.situacao)).toEqual(["cancelado", "enviado"]);
  });
  it("concluído não cancela", async () => {
    disparo({ situacao: "concluido" });
    await expect(d.cancelarDisparo(gestor, "d1")).rejects.toBeInstanceOf(ErroNegocio);
  });
});

describe("reenviarFalhas", () => {
  it("devolve à fila só quem não descadastrou e reabre o disparo concluído", async () => {
    disparo({ situacao: "concluido" });
    banco.estado.contatos.push(
      { id: "k1", telefone: "5562991234567", nome: "A", descadastradoEm: null },
      { id: "k2", telefone: "5562981112222", nome: "B", descadastradoEm: new Date() },
    );
    banco.estado.envios.push(
      { id: "e1", disparoId: "d1", contatoId: "k1", situacao: "falhou", erro: "x", tentativas: 1 },
      { id: "e2", disparoId: "d1", contatoId: "k2", situacao: "falhou", erro: "x", tentativas: 1 },
    );
    expect(await d.reenviarFalhas(gestor, "d1")).toBe(1);
    expect(banco.estado.envios[0]).toMatchObject({ situacao: "pendente", tentativas: 2, erro: null });
    expect(banco.estado.envios[1]).toMatchObject({ situacao: "falhou", tentativas: 1 });
    expect(banco.estado.disparos[0]!.situacao).toBe("aprovado");
    expect(banco.estado.auditorias[0]).toMatchObject({ acao: "whatsapp.oficial.disparo.reenviar", diff: { pessoas: 1 } });
  });
});

describe("reenviarFalhas depois de cancelar", () => {
  it("disparo cancelado durante o envio não é reaberto", async () => {
    disparo({ situacao: "enviando" });
    banco.estado.envios.push({ id: "e1", disparoId: "d1", contatoId: "k1", situacao: "pendente", custoMicroUsd: 0 });
    await d.cancelarDisparo(gestor, "d1");
    banco.estado.envios.push({ id: "e2", disparoId: "d1", contatoId: "k1", situacao: "falhou", erro: "x", tentativas: 1 });
    await expect(d.reenviarFalhas(gestor, "d1")).rejects.toBeInstanceOf(ErroNegocio);
    expect(banco.estado.disparos[0]!.situacao).toBe("cancelado");
    expect(banco.estado.envios.find((e) => e.id === "e2")!.situacao).toBe("falhou");
  });
});

describe("reenviarFalhas e o limite", () => {
  it("recusa devolver à fila o que passa do limite do mês", async () => {
    disparo({ situacao: "concluido" });
    banco.estado.config = { precoUtilidadeMicroUsd: 6800, precoMarketingMicroUsd: 62500, limiteOficialMicroUsd: 10_000 };
    banco.estado.contatos.push({ id: "k1", telefone: "5562991234567", nome: "A", descadastradoEm: null }, { id: "k2", telefone: "5562981112222", nome: "B", descadastradoEm: null });
    banco.estado.envios.push(
      { id: "e1", disparoId: "d1", contatoId: "k1", situacao: "falhou", tentativas: 1 },
      { id: "e2", disparoId: "d1", contatoId: "k2", situacao: "falhou", tentativas: 1 },
    );
    await expect(d.reenviarFalhas(gestor, "d1")).rejects.toThrow("limite do mês");
    expect(banco.estado.envios.every((e) => e.situacao === "falhou")).toBe(true);
  });
});

describe("relatório e gasto", () => {
  it("conta por situação e mascara o telefone", async () => {
    disparo({ situacao: "concluido" });
    banco.estado.contatos.push(
      { id: "k1", telefone: "5562991234567", nome: "Ana" },
      { id: "k2", telefone: "5562981112222", nome: "Bia" },
      { id: "k3", telefone: "5562971113333", nome: "Caio" },
      { id: "k4", telefone: "5562961114444", nome: "Duda" },
      { id: "k5", telefone: "5562951115555", nome: "Edu" },
    );
    const lido = new Date("2026-12-01T15:00:00Z");
    ["enviado", "entregue", "lido", "falhou", "cancelado"].forEach((s, i) =>
      banco.estado.envios.push({ id: `e${i}`, disparoId: "d1", contatoId: `k${i + 1}`, situacao: s, erro: s === "falhou" ? "Número inválido" : null, lidoEm: s === "lido" ? lido : null }),
    );
    banco.estado.respostas.push({ id: "r1", envioId: "e2", texto: "x".repeat(300), recebidaEm: lido });
    const r = await d.relatorioDisparo(gestor, "d1");
    expect(r.contagens).toEqual({ total: 5, enviadas: 3, entregues: 2, lidas: 1, respondidas: 1, falhas: 1, canceladas: 1, pendentes: 0 });
    expect(r.pessoas[0]).toMatchObject({ nome: "Ana", telefone: "+55 62 •••••-4567", situacao: "enviado" });
    expect(r.pessoas[2]!.resposta).toHaveLength(200);
    expect(r.pessoas[2]!.lidoEm).toEqual(lido);
    expect(r.pessoas[3]).toMatchObject({ erro: "Número inválido" });
    expect(JSON.stringify(banco.estado.auditorias)).not.toContain("9912");
  });

  it("listarDisparos traz o título, o modelo e as contagens", async () => {
    disparo({ situacao: "aprovado" });
    banco.estado.envios.push({ id: "e1", disparoId: "d1", contatoId: "k1", situacao: "pendente" }, { id: "e2", disparoId: "d1", contatoId: "k2", situacao: "lido" });
    const [x] = await d.listarDisparos(gestor);
    expect(x).toMatchObject({ id: "d1", titulo: "Aviso", modeloNome: "aviso", situacao: "aprovado" });
    expect(x!.contagens).toMatchObject({ total: 2, pendentes: 1, lidas: 1, enviadas: 1 });
  });

  it("gastoDoMes soma só o mês de São Paulo", async () => {
    const e = banco.estado.envios;
    e.push(
      { id: "a", enviadoEm: new Date("2026-12-01T02:59:00Z"), custoMicroUsd: 1000 }, // 30/11 em São Paulo
      { id: "b", enviadoEm: new Date("2026-12-01T03:00:00Z"), custoMicroUsd: 200 },
      { id: "c", enviadoEm: new Date("2026-12-31T20:00:00Z"), custoMicroUsd: 30 },
      { id: "d", enviadoEm: new Date("2027-01-01T03:00:00Z"), custoMicroUsd: 5000 },
    );
    expect(await d.gastoDoMes(new Date("2026-12-15T12:00:00Z"))).toBe(230);
  });
});

describe("permissão", () => {
  it("comercial não passa em nenhuma", async () => {
    const pub = { tipo: "turma" as const, turmaId: "t1" };
    await expect(d.previaDisparo(comercial, { modeloId: "mod1", publico: pub })).rejects.toBeInstanceOf(ErroPermissao);
    await expect(d.salvarDisparo(comercial, {})).rejects.toBeInstanceOf(ErroPermissao);
    await expect(d.aprovarDisparo(comercial, "d1")).rejects.toBeInstanceOf(ErroPermissao);
    await expect(d.cancelarDisparo(comercial, "d1")).rejects.toBeInstanceOf(ErroPermissao);
    await expect(d.reenviarFalhas(comercial, "d1")).rejects.toBeInstanceOf(ErroPermissao);
    await expect(d.listarDisparos(comercial)).rejects.toBeInstanceOf(ErroPermissao);
    await expect(d.relatorioDisparo(comercial, "d1")).rejects.toBeInstanceOf(ErroPermissao);
  });
});
