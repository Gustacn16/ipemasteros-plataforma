import { beforeEach, describe, expect, it, vi } from "vitest";
import { ErroNegocio } from "@/lib/erros";
import { ErroPermissao } from "@/lib/permissoes";
import { ErroMeta } from "@/lib/meta-graph";
import type { UsuarioAtual } from "@/lib/sessao";

type Linha = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const banco = vi.hoisted(() => {
  const estado = {
    modelos: [] as Record<string, any>[], // eslint-disable-line @typescript-eslint/no-explicit-any
    midias: [] as Record<string, any>[], // eslint-disable-line @typescript-eslint/no-explicit-any
    auditorias: [] as Record<string, any>[], // eslint-disable-line @typescript-eslint/no-explicit-any
    config: null as Record<string, any> | null, // eslint-disable-line @typescript-eslint/no-explicit-any
    seq: 0,
    chamadas: [] as string[],
    meta: [] as { metaId: string; nome: string; situacao: string; motivo: string | null; categoria?: "utilidade" | "marketing" | null }[],
    erroCriar: null as unknown,
  };
  const com = (m: Record<string, any>) => ({ ...m, midia: estado.midias.find((x) => x.id === m.midiaId) ?? null }); // eslint-disable-line @typescript-eslint/no-explicit-any
  const prisma = {
    modeloOficial: {
      count: async () => estado.modelos.length,
      findMany: async () => estado.modelos.map(com),
      findUnique: async ({ where }: { where: { id: string } }) => {
        const m = estado.modelos.find((x) => x.id === where.id);
        return m ? com(m) : null;
      },
      create: async ({ data }: { data: Linha }) => {
        if (estado.modelos.some((m) => m.nome === data.nome)) {
          const { Prisma } = await import("@/generated/prisma/client");
          throw new Prisma.PrismaClientKnownRequestError("dup", { code: "P2002", clientVersion: "x" });
        }
        const m = { id: `m${++estado.seq}`, situacao: "rascunho", motivo: null, metaId: null, sugestao: false, midiaId: null, enviadoParaAprovacaoEm: null, ...data };
        estado.modelos.push(m);
        return m;
      },
      update: async ({ where, data }: { where: { id: string }; data: Linha }) => {
        const m = estado.modelos.find((x) => x.id === where.id)!;
        Object.assign(m, data);
        return m;
      },
      updateMany: async ({ where, data }: { where: { id: string; situacao: string }; data: Linha }) => {
        const m = estado.modelos.find((x) => x.id === where.id);
        if (!m || m.situacao !== where.situacao) return { count: 0 };
        Object.assign(m, data);
        return { count: 1 };
      },
    },
    midiaOficial: {
      findUnique: async ({ where }: { where: { id: string } }) => estado.midias.find((x) => x.id === where.id) ?? null,
      create: async ({ data }: { data: Linha }) => {
        const m = { id: `d${++estado.seq}`, handleExemplo: null, ...data };
        estado.midias.push(m);
        return m;
      },
      update: async ({ where, data }: { where: { id: string }; data: Linha }) => {
        const m = estado.midias.find((x) => x.id === where.id)!;
        Object.assign(m, data);
        return m;
      },
    },
    disparoOficial: { findMany: async () => [] },
    envioOficial: { updateMany: async () => ({ count: 0 }), count: async () => 0 },
    configuracaoWhatsapp: {
      upsert: async ({ create, update }: { create: Linha; update: Linha }) => {
        estado.config = estado.config ? Object.assign(estado.config, update) : { ...create };
        return estado.config;
      },
      findUnique: async () => estado.config,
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
vi.mock("./cliente", async (original) => ({
  ...(await original<typeof import("./cliente")>()),
  lerConfigOficial: () => ({ token: "t", numeroId: "n", wabaId: "w" }),
  criarClienteOficial: () => ({
    subirExemplo: async () => {
      banco.estado.chamadas.push("subirExemplo");
      return "handle-1";
    },
    criarModelo: async () => {
      banco.estado.chamadas.push("criarModelo");
      if (banco.estado.erroCriar) throw banco.estado.erroCriar;
      return { metaId: "meta-1", situacao: "PENDING" };
    },
    editarModelo: async (metaId: string, corpo: Linha) => {
      banco.estado.chamadas.push(`editarModelo:${metaId}:${corpo.category}`);
    },
    listarModelos: async () => banco.estado.meta,
  }),
}));

const { listarModelos, salvarModelo, enviarParaAprovacao, sincronizarModelos, sincronizarModelosComo, salvarMidia } = await import("./modelos");

const gestor = { id: "g1", papel: "gestor" } as UsuarioAtual;
const comercial = { id: "u1", papel: "comercial" } as UsuarioAtual;

const valido = {
  nome: "meu_modelo", categoria: "utilidade", cabecalho: "nenhum", cabecalhoTexto: null,
  corpo: "Olá, {{1}}!", exemplos: ["Maria"], rodape: null, botoes: [],
};

beforeEach(() => {
  Object.assign(banco.estado, { modelos: [], midias: [], auditorias: [], config: null, seq: 0, chamadas: [], meta: [], erroCriar: null });
});

describe("permissão", () => {
  it("comercial é barrado em todas as funções", async () => {
    await expect(listarModelos(comercial)).rejects.toThrow(ErroPermissao);
    await expect(salvarModelo(comercial, valido)).rejects.toThrow(ErroPermissao);
    await expect(enviarParaAprovacao(comercial, "m1")).rejects.toThrow(ErroPermissao);
    await expect(sincronizarModelosComo(comercial, new Date())).rejects.toThrow(ErroPermissao);
    await expect(salvarMidia(comercial, new File([new Uint8Array([0xff, 0xd8, 0xff])], "a.jpg"))).rejects.toThrow(ErroPermissao);
  });
});

describe("listarModelos", () => {
  it("com o banco vazio cria as 4 sugestões, e de novo continua com 4", async () => {
    const a = await listarModelos(gestor);
    expect(a).toHaveLength(4);
    expect(a.every((m) => m.sugestao && m.situacao === "rascunho")).toBe(true);
    expect(await listarModelos(gestor)).toHaveLength(4);
  });
});

describe("salvarModelo", () => {
  it("cria rascunho e audita sem texto", async () => {
    const { id } = await salvarModelo(gestor, valido);
    expect(banco.estado.modelos.find((m) => m.id === id)?.situacao).toBe("rascunho");
    expect(banco.estado.auditorias[0].acao).toBe("whatsapp.modelo.criar");
    expect(JSON.stringify(banco.estado.auditorias[0])).not.toContain("Olá");
  });
  it("modelo em análise não pode ser editado", async () => {
    const { id } = await salvarModelo(gestor, valido);
    banco.estado.modelos[0].situacao = "em_analise";
    await expect(salvarModelo(gestor, { ...valido, id })).rejects.toThrow(ErroNegocio);
  });
  it("recusado volta a rascunho ao editar; o nome não muda depois de enviado", async () => {
    const { id } = await salvarModelo(gestor, valido);
    Object.assign(banco.estado.modelos[0], { situacao: "recusado", motivo: "x", enviadoParaAprovacaoEm: new Date() });
    await expect(salvarModelo(gestor, { ...valido, id, nome: "outro" })).rejects.toThrow(ErroNegocio);
    await salvarModelo(gestor, { ...valido, id, corpo: "Oi, {{1}}!" });
    expect(banco.estado.modelos[0]).toMatchObject({ situacao: "rascunho", motivo: null });
  });
  it("recusa modelo que viola as regras da Meta", async () => {
    await expect(salvarModelo(gestor, { ...valido, corpo: "Oi {{2}}", exemplos: ["a", "b"] })).rejects.toThrow(ErroNegocio);
  });
});

describe("enviarParaAprovacao", () => {
  async function comVideo() {
    banco.estado.midias.push({ id: "d0", nome: "a".repeat(32), tipo: "video/mp4", tamanho: 10, handleExemplo: null });
    const { id } = await salvarModelo(gestor, { ...valido, cabecalho: "video", midiaId: "d0" });
    return id;
  }
  it("sobe o exemplo antes de criar o modelo e passa para em_analise", async () => {
    const id = await comVideo();
    await enviarParaAprovacao(gestor, id);
    expect(banco.estado.chamadas).toEqual(["subirExemplo", "criarModelo"]);
    expect(banco.estado.midias[0].handleExemplo).toBe("handle-1");
    expect(banco.estado.modelos[0]).toMatchObject({ situacao: "em_analise", metaId: "meta-1" });
    expect(banco.estado.modelos[0].enviadoParaAprovacaoEm).toBeInstanceOf(Date);
  });
  it("sobe o exemplo de novo mesmo se já houver um recibo guardado", async () => {
    const id = await comVideo();
    banco.estado.midias[0].handleExemplo = "handle-velho";
    await enviarParaAprovacao(gestor, id);
    expect(banco.estado.chamadas).toEqual(["subirExemplo", "criarModelo"]);
    expect(banco.estado.midias[0].handleExemplo).toBe("handle-1");
  });
  it("erro da Meta vira ErroNegocio e o modelo continua rascunho", async () => {
    const { id } = await salvarModelo(gestor, valido);
    banco.estado.erroCriar = new ErroMeta("A Meta recusou: código 132000.", 132000);
    await expect(enviarParaAprovacao(gestor, id)).rejects.toThrow(new ErroNegocio("A Meta recusou: código 132000."));
    expect(banco.estado.modelos[0].situacao).toBe("rascunho");
  });
  it("recusado, corrigido e reenviado → edita o modelo da Meta em vez de criar outro", async () => {
    const { id } = await salvarModelo(gestor, valido);
    Object.assign(banco.estado.modelos[0], { situacao: "recusado", metaId: "meta-1", enviadoParaAprovacaoEm: new Date(), motivo: "INVALID_FORMAT", categoriaMudouEm: new Date() });
    await salvarModelo(gestor, { ...valido, id, corpo: "Oi, {{1}}!" });
    expect(banco.estado.modelos[0]).toMatchObject({ situacao: "rascunho", metaId: "meta-1" });
    await enviarParaAprovacao(gestor, id);
    expect(banco.estado.chamadas).toEqual(["editarModelo:meta-1:UTILITY"]);
    expect(banco.estado.modelos[0]).toMatchObject({ situacao: "em_analise", metaId: "meta-1", motivo: null, categoriaMudouEm: null });
  });
  it("exige rascunho", async () => {
    const { id } = await salvarModelo(gestor, valido);
    banco.estado.modelos[0].situacao = "aprovado";
    await expect(enviarParaAprovacao(gestor, id)).rejects.toThrow(ErroNegocio);
  });
  it("cabeçalho de vídeo sem arquivo não é enviado", async () => {
    const { id } = await salvarModelo(gestor, { ...valido, cabecalho: "video" });
    await expect(enviarParaAprovacao(gestor, id)).rejects.toThrow(ErroNegocio);
    expect(banco.estado.chamadas).toEqual([]);
  });
});

describe("sincronizarModelos", () => {
  it("muda em_analise para aprovado e grava a data", async () => {
    const { id } = await salvarModelo(gestor, valido);
    Object.assign(banco.estado.modelos[0], { situacao: "em_analise", metaId: "meta-1" });
    banco.estado.meta = [{ metaId: "meta-1", nome: "meu_modelo", situacao: "APPROVED", motivo: null }];
    const agora = new Date("2026-12-09T15:00:00Z");
    expect(await sincronizarModelos(agora)).toEqual({ atualizados: 1 });
    expect(banco.estado.modelos.find((m) => m.id === id)?.situacao).toBe("aprovado");
    expect(banco.estado.config?.modelosSincronizadosEm).toEqual(agora);
  });
  it("a Meta reclassificou: grava a categoria da Meta e a data, e conta como atualizado", async () => {
    await salvarModelo(gestor, valido);
    Object.assign(banco.estado.modelos[0], { situacao: "aprovado", metaId: "meta-1", enviadoParaAprovacaoEm: new Date() });
    banco.estado.meta = [{ metaId: "meta-1", nome: "meu_modelo", situacao: "APPROVED", motivo: null, categoria: "marketing" }];
    const agora = new Date("2026-12-10T15:00:00Z");
    expect(await sincronizarModelos(agora)).toEqual({ atualizados: 1 });
    expect(banco.estado.modelos[0]).toMatchObject({ categoria: "marketing", categoriaMudouEm: agora });
    expect(await sincronizarModelos(new Date())).toEqual({ atualizados: 0 });
  });
  it("remoto sem categoria ou com a mesma categoria não mexe", async () => {
    await salvarModelo(gestor, valido);
    Object.assign(banco.estado.modelos[0], { situacao: "aprovado", metaId: "meta-1", enviadoParaAprovacaoEm: new Date() });
    banco.estado.meta = [{ metaId: "meta-1", nome: "meu_modelo", situacao: "APPROVED", motivo: null, categoria: null }];
    expect(await sincronizarModelos(new Date())).toEqual({ atualizados: 0 });
    banco.estado.meta = [{ metaId: "meta-1", nome: "meu_modelo", situacao: "APPROVED", motivo: null, categoria: "utilidade" }];
    expect(await sincronizarModelos(new Date())).toEqual({ atualizados: 0 });
    expect(banco.estado.modelos[0].categoriaMudouEm).toBeUndefined();
  });
  it("rascunho sendo editado aqui não é reclassificado pela Meta", async () => {
    await salvarModelo(gestor, valido);
    Object.assign(banco.estado.modelos[0], { situacao: "rascunho", metaId: "meta-1", enviadoParaAprovacaoEm: new Date() });
    banco.estado.meta = [{ metaId: "meta-1", nome: "meu_modelo", situacao: "REJECTED", motivo: null, categoria: "marketing" }];
    expect(await sincronizarModelos(new Date())).toEqual({ atualizados: 0 });
    expect(banco.estado.modelos[0].categoria).toBe("utilidade");
  });
  it("recusado sendo corrigido (rascunho com metaId) não volta a recusado", async () => {
    await salvarModelo(gestor, valido);
    Object.assign(banco.estado.modelos[0], { situacao: "rascunho", metaId: "meta-1", enviadoParaAprovacaoEm: new Date() });
    banco.estado.meta = [{ metaId: "meta-1", nome: "meu_modelo", situacao: "REJECTED", motivo: "INVALID_FORMAT" }];
    expect(await sincronizarModelos(new Date())).toEqual({ atualizados: 0 });
    expect(banco.estado.modelos[0]).toMatchObject({ situacao: "rascunho", motivo: null });
  });
  it("rascunho nunca enviado com o mesmo nome de um modelo da Meta continua rascunho", async () => {
    await salvarModelo(gestor, valido);
    banco.estado.meta = [{ metaId: "meta-9", nome: "meu_modelo", situacao: "APPROVED", motivo: null }];
    expect(await sincronizarModelos(new Date())).toEqual({ atualizados: 0 });
    expect(banco.estado.modelos[0]).toMatchObject({ situacao: "rascunho", metaId: null });
  });
  it("casa por nome quando enviado e ainda sem metaId, e não mexe no que não mudou", async () => {
    await salvarModelo(gestor, valido);
    banco.estado.modelos[0].enviadoParaAprovacaoEm = new Date();
    banco.estado.meta = [{ metaId: "meta-9", nome: "meu_modelo", situacao: "PENDING", motivo: null }];
    await sincronizarModelos(new Date());
    expect(banco.estado.modelos[0].metaId).toBe("meta-9");
    expect(await sincronizarModelos(new Date())).toEqual({ atualizados: 0 });
  });
});

describe("salvarMidia", () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]);
  it("confere o tipo pelos bytes, não pelo nome nem pelo tipo declarado", async () => {
    const r = await salvarMidia(gestor, new File([png], "x.mp4", { type: "video/mp4" }));
    expect(r.nome).toMatch(/^[0-9a-f]{32}$/);
    expect(banco.estado.midias[0].tipo).toBe("image/png");
    expect(banco.estado.auditorias[0].acao).toBe("whatsapp.midia.subir");
  });
  it("aceita MP4 pelos bytes 4 a 7", async () => {
    const mp4 = new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0, 0]);
    await salvarMidia(gestor, new File([mp4], "v.bin"));
    expect(banco.estado.midias[0].tipo).toBe("video/mp4");
  });
  it("recusa arquivo de texto", async () => {
    await expect(salvarMidia(gestor, new File(["olá mundo"], "a.png", { type: "image/png" }))).rejects.toThrow(ErroNegocio);
  });
  it("recusa vídeo de 16 MB citando 15 MB", async () => {
    const grande = new Uint8Array(16 * 1024 * 1024);
    grande.set([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70]);
    await expect(salvarMidia(gestor, new File([grande], "v.mp4"))).rejects.toThrow(/15 MB/);
  });
  it("recusa imagem acima de 5 MB", async () => {
    const grande = new Uint8Array(6 * 1024 * 1024);
    grande.set(png);
    await expect(salvarMidia(gestor, new File([grande], "i.png"))).rejects.toThrow(/5 MB/);
  });
});
