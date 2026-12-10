import { beforeEach, describe, expect, it, vi } from "vitest";
import { ErroNegocio } from "@/lib/erros";
import { ErroPermissao } from "@/lib/permissoes";
import type { UsuarioAtual } from "@/lib/sessao";

type Linha = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const banco = vi.hoisted(() => {
  type L = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const estado = {
    contatos: [] as L[],
    usuarios: [] as L[],
    tags: [] as L[],
    ligacoes: [] as { contatoId: string; tagId: string }[],
    disparos: [] as L[],
    modelos: [] as L[],
    envios: [] as L[],
    respostas: [] as L[],
    auditorias: [] as L[],
    wheres: [] as L[],
    seq: 0,
  };

  // Avaliador mínimo dos filtros `where` do Prisma usados pelo serviço.
  function casa(linha: L, where: L | undefined, tipo: string): boolean {
    if (!where) return true;
    return Object.entries(where).every(([campo, cond]) => {
      if (campo === "OR")
        return (cond as L[]).some((c) => casa(linha, c, tipo));
      if (campo === "AND")
        return (cond as L[]).every((c) => casa(linha, c, tipo));
      if (cond && typeof cond === "object" && !(cond instanceof Date)) {
        if ("contains" in cond)
          return String(linha[campo] ?? "")
            .toLowerCase()
            .includes(String(cond.contains).toLowerCase());
        if ("in" in cond) return cond.in.includes(linha[campo]);
        if ("not" in cond) return linha[campo] !== cond.not;
        if ("gte" in cond)
          return linha[campo] != null && linha[campo] >= cond.gte;
        if ("some" in cond)
          return filhos(linha, campo, tipo).some((f) =>
            casa(f, cond.some, campo),
          );
        // relação 1:1 aninhada (ex.: envio: { disparoId })
        const alvo = filhos(linha, campo, tipo)[0];
        return alvo ? casa(alvo, cond, campo) : false;
      }
      return linha[campo] === cond;
    });
  }
  function filhos(linha: L, campo: string, tipo: string): L[] {
    if (tipo === "contato" && campo === "respostas")
      return estado.respostas
        .filter((r) => r.contatoId === linha.id)
        .map(comEnvio);
    if (tipo === "contato" && campo === "tagsCrm")
      return estado.ligacoes.filter((l) => l.contatoId === linha.id);
    if (tipo === "resposta" && campo === "envio")
      return estado.envios.filter((e) => e.id === linha.envioId);
    if (tipo === "respostas" && campo === "envio")
      return estado.envios.filter((e) => e.id === linha.envioId);
    return [];
  }
  const comEnvio = (r: L) => {
    const envio = estado.envios.find((e) => e.id === r.envioId);
    const disparo = envio
      ? estado.disparos.find((d) => d.id === envio.disparoId)
      : null;
    return { ...r, envio: envio ? { ...envio, disparo } : null };
  };
  const montar = (c: L, incluir?: L) => ({
    ...c,
    tagsCrm: estado.ligacoes
      .filter((l) => l.contatoId === c.id)
      .map((l) => ({ tag: estado.tags.find((t) => t.id === l.tagId) })),
    responsavel: (() => {
      const u = estado.usuarios.find((x) => x.id === c.responsavelId);
      return u ? { id: u.id, nome: u.nome } : null;
    })(),
    respostas: estado.respostas
      .filter(
        (r) =>
          r.contatoId === c.id &&
          casa(r, incluir?.respostas?.where, "resposta"),
      )
      .sort((a, b) => b.recebidaEm.getTime() - a.recebidaEm.getTime())
      .map(comEnvio),
  });

  const prisma = {
    contatoOficial: {
      findMany: async ({ where, take, include }: L) => {
        estado.wheres.push(where);
        const l = estado.contatos
          .filter((c) => casa({ ...c, respostas: undefined }, where, "contato"))
          .sort(
            (a, b) =>
              (b.ultimaRespostaEm?.getTime() ?? 0) -
              (a.ultimaRespostaEm?.getTime() ?? 0),
          )
          .map((c) => montar(c, include));
        return take ? l.slice(0, take) : l;
      },
      count: async ({ where }: L) =>
        estado.contatos.filter((c) => casa(c, where, "contato")).length,
      findUnique: async ({ where }: L) => {
        const c = estado.contatos.find((x) => x.id === where.id);
        return c ? montar(c) : null;
      },
      update: async ({ where, data }: L) =>
        Object.assign(
          estado.contatos.find((x) => x.id === where.id)!,
          data,
        ),
    },
    usuario: {
      findUnique: async ({ where }: L) =>
        estado.usuarios.find((u) => u.id === where.id) ?? null,
    },
    tagCrm: {
      findMany: async () => [...estado.tags],
      findUnique: async ({ where }: L) =>
        estado.tags.find((t) => t.id === where.id) ?? null,
      create: async ({ data }: L) => {
        const t = { id: `t${++estado.seq}`, ...data };
        estado.tags.push(t);
        return t;
      },
      update: async ({ where, data }: L) =>
        Object.assign(
          estado.tags.find((t) => t.id === where.id)!,
          data,
        ),
      delete: async ({ where }: L) => {
        estado.tags = estado.tags.filter((t) => t.id !== where.id);
        estado.ligacoes = estado.ligacoes.filter((l) => l.tagId !== where.id);
      },
    },
    contatoTagCrm: {
      createMany: async ({ data }: L) => {
        for (const d of data)
          if (
            !estado.ligacoes.some(
              (l) => l.contatoId === d.contatoId && l.tagId === d.tagId,
            )
          )
            estado.ligacoes.push(d);
        return { count: data.length };
      },
      deleteMany: async ({ where }: L) => {
        estado.ligacoes = estado.ligacoes.filter(
          (l) => !(l.contatoId === where.contatoId && l.tagId === where.tagId),
        );
        return { count: 1 };
      },
    },
    disparoOficial: {
      findUnique: async ({ where }: L) =>
        estado.disparos.find((d) => d.id === where.id) ?? null,
    },
    modeloOficial: {
      findUnique: async ({ where }: L) =>
        estado.modelos.find((m) => m.id === where.id) ?? null,
    },
    envioOficial: {
      updateMany: async ({ where, data }: L) => {
        const alvo = estado.envios.filter((e) => e.contatoId === where.contatoId && e.situacao === where.situacao);
        alvo.forEach((e) => Object.assign(e, data));
        return { count: alvo.length };
      },
      groupBy: async ({ where }: L) => {
        const por = new Map<string, number>();
        for (const e of estado.envios.filter(
          (x) => x.disparoId === where.disparoId,
        ))
          por.set(e.situacao, (por.get(e.situacao) ?? 0) + 1);
        return [...por].map(([situacao, n]) => ({
          situacao,
          _count: { _all: n },
        }));
      },
    },
    respostaOficial: {
      findMany: async ({ where }: L) =>
        estado.respostas.filter((r) => casa(r, where, "resposta")),
    },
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

const crm = await import("./crm");

const gestor = { id: "g1", papel: "gestor" } as UsuarioAtual;
const semPermissao = { id: "x", papel: "comercial" } as UsuarioAtual;
const hora = (h: number) => new Date(Date.UTC(2026, 11, 10, h));

beforeEach(() => {
  const e = banco.estado;
  e.contatos = [
    {
      id: "c1",
      nome: "Ana",
      telefone: "5562991234567",
      etapaCrm: "nova",
      responsavelId: null,
      notaCrm: null,
      ultimaRespostaEm: hora(10),
    },
    {
      id: "c2",
      nome: "Beto",
      telefone: "5562981112222",
      etapaCrm: "nova",
      responsavelId: "u1",
      notaCrm: null,
      ultimaRespostaEm: hora(12),
    },
    {
      id: "c3",
      nome: "Caio",
      telefone: "5562977778888",
      etapaCrm: "resolvida",
      responsavelId: null,
      notaCrm: "oi",
      ultimaRespostaEm: hora(9),
    },
    {
      id: "c4",
      nome: "Nunca respondeu",
      telefone: "5562966665555",
      etapaCrm: null,
      responsavelId: null,
      notaCrm: null,
      ultimaRespostaEm: null,
    },
  ];
  e.usuarios = [
    { id: "u1", nome: "Maria", ativo: true },
    { id: "u2", nome: "Inativo", ativo: false },
  ];
  e.tags = [];
  e.ligacoes = [];
  e.modelos = [
    {
      id: "m1",
      botoes: [
        { tipo: "resposta", texto: "Quero" },
        { tipo: "resposta", texto: "Mais informações" },
        { tipo: "url", texto: "Site", url: "https://x.com" },
      ],
    },
  ];
  e.disparos = [
    { id: "d1", titulo: "Promoção", modeloId: "m1" },
    { id: "d2", titulo: "Aviso", modeloId: "m1" },
  ];
  e.envios = [
    { id: "e1", disparoId: "d1", contatoId: "c1", situacao: "lido" },
    { id: "e2", disparoId: "d1", contatoId: "c2", situacao: "entregue" },
    { id: "e3", disparoId: "d1", contatoId: "c3", situacao: "enviado" },
    { id: "e4", disparoId: "d1", contatoId: "c4", situacao: "falhou" },
    { id: "e5", disparoId: "d2", contatoId: "c3", situacao: "lido" },
  ];
  e.respostas = [
    {
      id: "r1",
      contatoId: "c1",
      envioId: "e1",
      texto: "Quero",
      descadastrou: false,
      recebidaEm: hora(10),
    },
    {
      id: "r1b",
      contatoId: "c1",
      envioId: "e1",
      texto: "Quero",
      descadastrou: false,
      recebidaEm: hora(9),
    },
    {
      id: "r2",
      contatoId: "c2",
      envioId: "e2",
      texto: "Mais informações",
      descadastrou: false,
      recebidaEm: hora(12),
    },
    {
      id: "r3",
      contatoId: "c3",
      envioId: "e5",
      texto: "ok",
      descadastrou: false,
      recebidaEm: hora(9),
    },
  ];
  e.auditorias = [];
  e.wheres = [];
  e.seq = 0;
});

describe("permissão", () => {
  it("recusa quem não tem whatsapp:oficial", async () => {
    await expect(crm.quadroCrm(semPermissao, {})).rejects.toBeInstanceOf(
      ErroPermissao,
    );
    await expect(
      crm.moverEtapaCrm(semPermissao, "c1", "resolvida"),
    ).rejects.toBeInstanceOf(ErroPermissao);
    await expect(crm.contarNovasCrm(semPermissao)).rejects.toBeInstanceOf(
      ErroPermissao,
    );
  });
});

describe("quadroCrm", () => {
  it("agrupa por etapa e ignora contatos sem etapa", async () => {
    const q = await crm.quadroCrm(gestor, {});
    expect(q.colunas.nova.map((c) => c.contatoId)).toEqual(["c2", "c1"]);
    expect(q.colunas.resolvida.map((c) => c.contatoId)).toEqual(["c3"]);
    expect(q.totais).toEqual({
      nova: 2,
      em_atendimento: 0,
      resolvida: 1,
      sem_interesse: 0,
      saiu: 0,
    });
    const todos = Object.values(q.colunas).flat();
    expect(todos.some((c) => c.contatoId === "c4")).toBe(false);
  });

  it("monta o cartão com campanha da resposta mais recente, responsável e tags", async () => {
    banco.estado.tags = [{ id: "t1", nome: "VIP", cor: "#3b82f6" }];
    banco.estado.ligacoes = [{ contatoId: "c2", tagId: "t1" }];
    const q = await crm.quadroCrm(gestor, {});
    const c2 = q.colunas.nova.find((c) => c.contatoId === "c2")!;
    expect(c2.campanha).toEqual({ disparoId: "d1", nome: "Promoção" });
    expect(c2.ultimaResposta).toEqual({
      texto: "Mais informações",
      recebidaEm: hora(12),
    });
    expect(c2.responsavel).toEqual({ id: "u1", nome: "Maria" });
    expect(c2.tags).toEqual([{ id: "t1", nome: "VIP", cor: "#3b82f6" }]);
    const c3 = q.colunas.resolvida[0]!;
    expect(c3.campanha).toEqual({ disparoId: "d2", nome: "Aviso" });
  });

  it("filtro por disparo traz só quem respondeu àquele disparo", async () => {
    const q = await crm.quadroCrm(gestor, { disparoId: "d1" });
    // c3 recebeu o d1 mas só respondeu ao d2; c4 recebeu e não respondeu
    expect(
      Object.values(q.colunas)
        .flat()
        .map((c) => c.contatoId)
        .sort(),
    ).toEqual(["c1", "c2"]);
  });

  it("com filtro de disparo, campanha e última resposta são daquele disparo", async () => {
    // c3 respondeu ao d2 às 9h; passa a ter resposta mais recente ao d1
    banco.estado.respostas.push({
      id: "r10",
      contatoId: "c3",
      envioId: "e3",
      texto: "depois",
      descadastrou: false,
      recebidaEm: hora(15),
    });
    const geral = (await crm.quadroCrm(gestor, {})).colunas.resolvida[0]!;
    expect(geral.campanha?.disparoId).toBe("d1");
    const d2 = (await crm.quadroCrm(gestor, { disparoId: "d2" })).colunas
      .resolvida[0]!;
    expect(d2.campanha).toEqual({ disparoId: "d2", nome: "Aviso" });
    expect(d2.ultimaResposta?.texto).toBe("ok");
  });

  it("monta o where com disparo, tag e desde; busca de nome não procura telefone", async () => {
    const desde = hora(8);
    await crm.quadroCrm(gestor, { disparoId: "d1", tagId: "t1", desde });
    expect(banco.estado.wheres[0]).toEqual({
      AND: [
        { respostas: { some: { envio: { disparoId: "d1" } } } },
        { tagsCrm: { some: { tagId: "t1" } } },
        { ultimaRespostaEm: { gte: desde } },
      ],
      etapaCrm: "nova",
    });
    banco.estado.wheres = [];
    await crm.quadroCrm(gestor, { busca: "Ana 12" });
    expect(banco.estado.wheres[0]!.AND[0].OR).toEqual([
      { nome: { contains: "Ana 12" } },
    ]);
    banco.estado.wheres = [];
    await crm.quadroCrm(gestor, { busca: "(62) 9912" });
    expect(banco.estado.wheres[0]!.AND[0].OR).toHaveLength(2);
  });

  it("limite inválido usa o padrão", async () => {
    await expect(
      crm.quadroCrm(gestor, { limite: Number.NaN }),
    ).resolves.toBeDefined();
  });

  it("filtra por tag, responsável e busca por telefone ou nome", async () => {
    banco.estado.tags = [{ id: "t1", nome: "VIP", cor: "#3b82f6" }];
    banco.estado.ligacoes = [{ contatoId: "c1", tagId: "t1" }];
    expect(
      (await crm.quadroCrm(gestor, { tagId: "t1" })).colunas.nova.map(
        (c) => c.contatoId,
      ),
    ).toEqual(["c1"]);
    expect(
      (await crm.quadroCrm(gestor, { responsavelId: "u1" })).colunas.nova.map(
        (c) => c.contatoId,
      ),
    ).toEqual(["c2"]);
    expect(
      (await crm.quadroCrm(gestor, { busca: "9912" })).colunas.nova.map(
        (c) => c.contatoId,
      ),
    ).toEqual(["c1"]);
    expect(
      (await crm.quadroCrm(gestor, { busca: "caio" })).colunas.resolvida.map(
        (c) => c.contatoId,
      ),
    ).toEqual(["c3"]);
  });

  it("respeita o limite por coluna mas mantém o total", async () => {
    const q = await crm.quadroCrm(gestor, { limite: 1 });
    expect(q.colunas.nova).toHaveLength(1);
    expect(q.totais.nova).toBe(2);
  });
});

describe("detalheContatoCrm", () => {
  it("traz nota e histórico de respostas com a campanha de cada uma", async () => {
    const d = await crm.detalheContatoCrm(gestor, "c1");
    expect(d.cartao.nome).toBe("Ana");
    expect(d.respostas.map((r) => r.campanha)).toEqual([
      "Promoção",
      "Promoção",
    ]);
    const d3 = await crm.detalheContatoCrm(gestor, "c3");
    expect(d3.nota).toBe("oi");
  });
  it("contato inexistente ou sem resposta dá ErroNegocio", async () => {
    await expect(crm.detalheContatoCrm(gestor, "nada")).rejects.toBeInstanceOf(
      ErroNegocio,
    );
    await expect(crm.detalheContatoCrm(gestor, "c4")).rejects.toBeInstanceOf(
      ErroNegocio,
    );
  });
});

describe("alterações", () => {
  it("moverEtapaCrm grava e audita", async () => {
    await crm.moverEtapaCrm(gestor, "c1", "em_atendimento");
    expect(banco.estado.contatos[0]!.etapaCrm).toBe("em_atendimento");
    expect(banco.estado.auditorias[0]).toMatchObject({
      acao: "whatsapp.crm.etapa",
      entidadeId: "c1",
      usuarioId: "g1",
    });
  });

  it("mover para saiu descadastra e cancela envios pendentes", async () => {
    banco.estado.envios.push({ id: "ep", contatoId: "c1", situacao: "pendente", erro: null, disparoId: "d1" });
    banco.estado.envios.push({ id: "ee", contatoId: "c1", situacao: "enviado", erro: null, disparoId: "d1" });
    await crm.moverEtapaCrm(gestor, "c1", "saiu");
    expect(banco.estado.contatos[0]).toMatchObject({ etapaCrm: "saiu", motivoDescadastro: "crm" });
    expect(banco.estado.contatos[0]!.descadastradoEm).toBeInstanceOf(Date);
    expect(banco.estado.envios.find((e) => e.id === "ep")).toMatchObject({ situacao: "cancelado", erro: "Descadastrado." });
    expect(banco.estado.envios.find((e) => e.id === "ee")!.situacao).toBe("enviado");
    expect((await crm.detalheContatoCrm(gestor, "c1")).descadastrado).toBe(true);
  });

  it("sair de saiu não reinscreve", async () => {
    const antes = new Date("2026-01-01T00:00:00Z");
    Object.assign(banco.estado.contatos[0]!, { etapaCrm: "saiu", descadastradoEm: antes, motivoDescadastro: "resposta" });
    await crm.moverEtapaCrm(gestor, "c1", "nova");
    expect(banco.estado.contatos[0]).toMatchObject({ etapaCrm: "nova", descadastradoEm: antes, motivoDescadastro: "resposta" });
  });

  it("recusa etapa inválida e contato que nunca respondeu", async () => {
    await expect(
      crm.moverEtapaCrm(gestor, "c1", "xis" as never),
    ).rejects.toThrow();
    await expect(
      crm.moverEtapaCrm(gestor, "c4", "resolvida"),
    ).rejects.toBeInstanceOf(ErroNegocio);
  });

  it("definirResponsavelCrm: inexistente ou inativo recusa; ativo grava; null limpa", async () => {
    await expect(
      crm.definirResponsavelCrm(gestor, "c1", "zzz"),
    ).rejects.toBeInstanceOf(ErroNegocio);
    await expect(
      crm.definirResponsavelCrm(gestor, "c1", "u2"),
    ).rejects.toBeInstanceOf(ErroNegocio);
    await crm.definirResponsavelCrm(gestor, "c1", "u1");
    expect(banco.estado.contatos[0]!.responsavelId).toBe("u1");
    expect(banco.estado.auditorias.at(-1)).toMatchObject({
      acao: "whatsapp.crm.responsavel",
    });
    await crm.definirResponsavelCrm(gestor, "c1", null);
    expect(banco.estado.contatos[0]!.responsavelId).toBeNull();
  });

  it("salvarNotaCrm: 1001 caracteres recusa; vazio vira null; grava", async () => {
    await expect(
      crm.salvarNotaCrm(gestor, "c1", "a".repeat(1001)),
    ).rejects.toBeInstanceOf(ErroNegocio);
    await crm.salvarNotaCrm(gestor, "c1", "ligar amanhã");
    expect(banco.estado.contatos[0]!.notaCrm).toBe("ligar amanhã");
    await crm.salvarNotaCrm(gestor, "c1", "   ");
    expect(banco.estado.contatos[0]!.notaCrm).toBeNull();
    expect(banco.estado.auditorias.at(-1)).toMatchObject({
      acao: "whatsapp.crm.nota",
    });
  });

  it("contarNovasCrm conta a etapa nova", async () => {
    expect(await crm.contarNovasCrm(gestor)).toBe(2);
  });
});

describe("tags", () => {
  it("adicionarTagCrm reaproveita a tag sem diferenciar maiúsculas e cicla a paleta", async () => {
    const a = await crm.adicionarTagCrm(gestor, "c1", "VIP");
    const b = await crm.adicionarTagCrm(gestor, "c2", "vip");
    expect(b.id).toBe(a.id);
    expect(banco.estado.tags).toHaveLength(1);
    expect(banco.estado.ligacoes).toHaveLength(2);
    expect(banco.estado.auditorias.at(-1)).toMatchObject({
      acao: "whatsapp.crm.tag",
    });
    const c = await crm.adicionarTagCrm(gestor, "c1", "Outra");
    expect(c.cor).not.toBe(a.cor);
    for (let i = 0; i < 7; i++)
      await crm.adicionarTagCrm(gestor, "c1", `t${i}`);
    expect(banco.estado.tags[8]!.cor).toBe(banco.estado.tags[0]!.cor);
  });

  it("id inválido dá ErroNegocio", async () => {
    await expect(crm.moverEtapaCrm(gestor, "", "nova")).rejects.toBeInstanceOf(
      ErroNegocio,
    );
    await expect(
      crm.removerTagCrm(gestor, "c1", "x".repeat(41)),
    ).rejects.toBeInstanceOf(ErroNegocio);
  });

  it("recusa nome vazio ou com 31 caracteres", async () => {
    await expect(
      crm.adicionarTagCrm(gestor, "c1", "  "),
    ).rejects.toBeInstanceOf(ErroNegocio);
    await expect(
      crm.adicionarTagCrm(gestor, "c1", "a".repeat(31)),
    ).rejects.toBeInstanceOf(ErroNegocio);
  });

  it("remove, lista, renomeia e apaga", async () => {
    const a = await crm.adicionarTagCrm(gestor, "c1", "VIP");
    await crm.removerTagCrm(gestor, "c1", a.id);
    expect(banco.estado.ligacoes).toHaveLength(0);
    expect((await crm.listarTagsCrm(gestor)).map((t) => t.nome)).toEqual([
      "VIP",
    ]);
    await crm.adicionarTagCrm(gestor, "c1", "Outra");
    await expect(
      crm.renomearTagCrm(gestor, a.id, "outra"),
    ).rejects.toBeInstanceOf(ErroNegocio);
    await crm.renomearTagCrm(gestor, a.id, "Premium");
    expect(banco.estado.tags[0]!.nome).toBe("Premium");
    await crm.apagarTagCrm(gestor, a.id);
    expect(banco.estado.tags.map((t) => t.nome)).toEqual(["Outra"]);
  });
});

describe("resumoCampanhaCrm", () => {
  it("conta envios, respostas e botões uma vez por contato", async () => {
    const r = await crm.resumoCampanhaCrm(gestor, "d1");
    expect(r).toMatchObject({
      enviados: 3,
      entregues: 2,
      lidos: 1,
      responderam: 2,
    });
    // c1 respondeu "Quero" duas vezes, conta uma
    expect(r.porBotao).toEqual([
      { texto: "Quero", quantidade: 1 },
      { texto: "Mais informações", quantidade: 1 },
    ]);
  });

  it("conta 2 em Quero quando dois contatos clicaram", async () => {
    banco.estado.respostas.push({
      id: "r9",
      contatoId: "c2",
      envioId: "e2",
      texto: "Quero",
      descadastrou: false,
      recebidaEm: hora(13),
    });
    const r = await crm.resumoCampanhaCrm(gestor, "d1");
    expect(r.porBotao.find((b) => b.texto === "Quero")!.quantidade).toBe(2);
    expect(
      r.porBotao.find((b) => b.texto === "Mais informações")!.quantidade,
    ).toBe(1);
  });

  it("disparo inexistente dá ErroNegocio", async () => {
    await expect(crm.resumoCampanhaCrm(gestor, "nada")).rejects.toBeInstanceOf(
      ErroNegocio,
    );
  });
});
