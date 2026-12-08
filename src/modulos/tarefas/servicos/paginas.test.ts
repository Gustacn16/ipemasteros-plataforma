import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UsuarioAtual } from "@/lib/sessao";

// Banco em memória só com o que o serviço de páginas usa.
const banco = vi.hoisted(() => {
  type Linha = Record<string, unknown> & { id: string };
  const estado = { paginas: [] as Linha[], espacos: [] as Linha[], listas: [] as Linha[], seq: 0 };
  const casa = (l: Linha, where: Record<string, unknown>) =>
    Object.entries(where).every(([k, v]) => {
      if (k === "espaco" || k === "AND" || k === "OR") return true; // visibilidade: todos os espaços do fake são visíveis
      if (v && typeof v === "object" && "in" in v) return (v as { in: unknown[] }).in.includes(l[k]);
      return (l[k] ?? null) === v;
    });
  const tabela = (lista: () => Linha[]) => ({
    findFirst: async ({ where }: { where: Record<string, unknown> }) => {
      const w = (where.AND as Record<string, unknown>[] | undefined)?.reduce((a, b) => ({ ...a, ...b }), {}) ?? where;
      return lista().find((l) => casa(l, w)) ?? null;
    },
    findMany: async ({ where }: { where: Record<string, unknown> }) => lista().filter((l) => casa(l, where)),
    aggregate: async ({ where }: { where: Record<string, unknown> }) => {
      const ordens = lista().filter((l) => casa(l, where)).map((l) => Number(l.ordem));
      return { _max: { ordem: ordens.length ? Math.max(...ordens) : null } };
    },
    create: async ({ data }: { data: Record<string, unknown> }) => {
      const l = { id: `p${++estado.seq}`, paiId: null, excluidoEm: null, versao: 1, listaId: null, ...data };
      lista().push(l);
      return l;
    },
    update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) =>
      Object.assign(lista().find((l) => l.id === where.id)!, data),
    updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
      const alvo = lista().filter((l) => casa(l, where));
      for (const l of alvo) {
        const { versao, ...resto } = data as { versao?: { increment: number } };
        Object.assign(l, resto);
        if (versao) l.versao = Number(l.versao) + versao.increment;
      }
      return { count: alvo.length };
    },
  });
  const prisma = {
    paginaTarefas: tabela(() => estado.paginas),
    espaco: tabela(() => estado.espacos),
    lista: tabela(() => estado.listas),
    $transaction: async (fn: (tx: unknown) => unknown) => fn(prisma),
  };
  return { estado, prisma };
});

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({ prisma: banco.prisma }));

const { criarPagina, definirListaPainel, excluirPagina, moverPagina, salvarPagina } = await import("./paginas");

const usuario = (papel: UsuarioAtual["papel"]): UsuarioAtual =>
  ({ id: "u1", nome: "Gu", apelido: null, email: "g@x", papel, imagem: null }) as UsuarioAtual;
const admin = usuario("admin");
const doc = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "oi" }] }] };

beforeEach(() => {
  banco.estado.paginas = [];
  banco.estado.listas = [{ id: "L1", espacoId: "E1", excluidoEm: null }, { id: "L2", espacoId: "E2", excluidoEm: null }];
  banco.estado.espacos = [{ id: "E1", excluidoEm: null }, { id: "E2", excluidoEm: null }];
  banco.estado.seq = 0;
});

async function arvoreABC() {
  const a = await criarPagina(admin, { espacoId: "E1" });
  const b = await criarPagina(admin, { espacoId: "E1", paiId: a.id });
  const c = await criarPagina(admin, { espacoId: "E1", paiId: b.id });
  return { a: a.id, b: b.id, c: c.id };
}

describe("estrutura das páginas", () => {
  it("excluir a página leva junto filhas e netas", async () => {
    const { a } = await arvoreABC();
    await excluirPagina(admin, a);
    expect(banco.estado.paginas.every((p) => p.excluidoEm instanceof Date)).toBe(true);
  });

  it("não deixa mover a página para dentro de uma descendente", async () => {
    const { a, c } = await arvoreABC();
    await expect(moverPagina(admin, a, c)).rejects.toThrow("Uma página não pode ficar dentro dela mesma.");
    await expect(moverPagina(admin, a, a)).rejects.toThrow("Uma página não pode ficar dentro dela mesma.");
  });

  it("não deixa mover para baixo de página de outro espaço", async () => {
    const { a } = await arvoreABC();
    const outra = await criarPagina(admin, { espacoId: "E2" });
    await expect(moverPagina(admin, a, outra.id)).rejects.toThrow("Não encontrado.");
  });

  it("mover para a raiz tira o pai", async () => {
    const { c } = await arvoreABC();
    await moverPagina(admin, c, null);
    expect(banco.estado.paginas.find((p) => p.id === c)!.paiId).toBeNull();
  });

  it("quem não gerencia listas não cria página", async () => {
    await expect(criarPagina(usuario("professor"), { espacoId: "E1" })).rejects.toThrow("Sem permissão");
  });
});

describe("salvar a página", () => {
  it("segundo salvamento com a versão antiga dá conflito e não sobrescreve", async () => {
    const { a } = await arvoreABC();
    const r = await salvarPagina(admin, { paginaId: a, versao: 1, titulo: "Primeira", conteudo: doc });
    expect(r.versao).toBe(2);
    await expect(salvarPagina(admin, { paginaId: a, versao: 1, titulo: "Segunda", conteudo: doc })).rejects.toThrow(
      "Outra pessoa alterou esta página. Copie o seu texto e recarregue.",
    );
    expect(banco.estado.paginas.find((p) => p.id === a)!.titulo).toBe("Primeira");
  });

  it("recusa conteúdo com bloco desconhecido", async () => {
    const { a } = await arvoreABC();
    await expect(salvarPagina(admin, { paginaId: a, versao: 1, titulo: "T", conteudo: { type: "doc", content: [{ type: "image" }] } })).rejects.toThrow();
  });

  it("lista do painel precisa ser do mesmo espaço", async () => {
    const { a } = await arvoreABC();
    await expect(definirListaPainel(admin, a, "L2")).rejects.toThrow("Não encontrado.");
    await definirListaPainel(admin, a, "L1");
    expect(banco.estado.paginas.find((p) => p.id === a)!.listaId).toBe("L1");
  });
});
