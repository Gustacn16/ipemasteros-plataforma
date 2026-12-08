import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UsuarioAtual } from "@/lib/sessao";

const banco = vi.hoisted(() => {
  type Linha = Record<string, unknown> & { id: string };
  const estado = { comentarios: [] as Linha[], mencoes: [] as { comentarioId: string; usuarioId: string; lidaEm: Date | null }[], seq: 0 };
  const prisma = {
    usuario: {
      findMany: async () => [
        { id: "u1", nome: "Gu" },
        { id: "u2", nome: "Ana" },
        { id: "u3", nome: "Bruno" },
      ],
    },
    comentarioTarefa: {
      create: async ({ data }: { data: { tarefaId: string; autorId: string; texto: string; mencoes: { create: { usuarioId: string }[] } } }) => {
        const c = { id: `c${++estado.seq}`, tarefaId: data.tarefaId, autorId: data.autorId, texto: data.texto, excluidoEm: null };
        estado.comentarios.push(c);
        for (const m of data.mencoes.create) estado.mencoes.push({ comentarioId: c.id, usuarioId: m.usuarioId, lidaEm: null });
        return { id: c.id };
      },
      findFirst: async ({ where }: { where: { id: string } }) => {
        const c = estado.comentarios.find((l) => l.id === where.id && !l.excluidoEm);
        return c ? { ...c, mencoes: estado.mencoes.filter((m) => m.comentarioId === c.id) } : null;
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) =>
        Object.assign(estado.comentarios.find((l) => l.id === where.id)!, data),
    },
    mencaoComentario: {
      deleteMany: async ({ where }: { where: { comentarioId: string; usuarioId: { notIn: string[] } } }) => {
        estado.mencoes = estado.mencoes.filter((m) => m.comentarioId !== where.comentarioId || where.usuarioId.notIn.includes(m.usuarioId));
      },
      createMany: async ({ data }: { data: { comentarioId: string; usuarioId: string }[] }) => {
        for (const d of data) estado.mencoes.push({ ...d, lidaEm: null });
      },
    },
    $transaction: async (ops: Promise<unknown>[]) => {
      for (const op of ops) await op;
    },
  };
  return { estado, prisma };
});

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({ prisma: banco.prisma }));
vi.mock("./acesso", async (original) => ({
  ...(await original<typeof import("./acesso")>()),
  exigirTarefa: async (_ator: unknown, id: string) => ({ id, lista: { id: "L1", espacoId: "E1" } }),
}));

const { comentar, editarComentario, excluirComentario } = await import("./comentarios");

const usuario = (id: string, papel: UsuarioAtual["papel"]): UsuarioAtual =>
  ({ id, nome: id, apelido: null, email: `${id}@x`, papel, imagem: null }) as UsuarioAtual;
const gu = usuario("u1", "colaborador");
const ana = usuario("u2", "colaborador");
const admin = usuario("u9", "admin");
const professor = usuario("u7", "professor");

beforeEach(() => {
  banco.estado.comentarios = [];
  banco.estado.mencoes = [];
  banco.estado.seq = 0;
});

describe("comentários", () => {
  it("professor não comenta (não abre o painel)", async () => {
    await expect(comentar(professor, { tarefaId: "t1", texto: "oi", mencionados: [] })).rejects.toThrow();
  });

  it("grava só as menções válidas (no texto, marcáveis, sem o autor)", async () => {
    await comentar(gu, { tarefaId: "t1", texto: "@Ana confere 00:42, @Gu", mencionados: ["u2", "u3", "u1", "fora"] });
    expect(banco.estado.mencoes.map((m) => m.usuarioId)).toEqual(["u2"]);
  });

  it("ao editar, menção nova entra e a removida sai", async () => {
    const { id } = await comentar(gu, { tarefaId: "t1", texto: "@Ana oi", mencionados: ["u2"] });
    await editarComentario(gu, { comentarioId: id, texto: "@Bruno oi", mencionados: ["u3"] });
    expect(banco.estado.mencoes.map((m) => m.usuarioId)).toEqual(["u3"]);
    expect(banco.estado.comentarios[0].editadoEm).toBeInstanceOf(Date);
  });

  it("só o autor edita", async () => {
    const { id } = await comentar(gu, { tarefaId: "t1", texto: "oi", mencionados: [] });
    await expect(editarComentario(ana, { comentarioId: id, texto: "x", mencionados: [] })).rejects.toThrow("Só quem escreveu");
  });

  it("outra pessoa não apaga; admin apaga", async () => {
    const { id } = await comentar(gu, { tarefaId: "t1", texto: "oi", mencionados: [] });
    await expect(excluirComentario(ana, id)).rejects.toThrow();
    await excluirComentario(admin, id);
    expect(banco.estado.comentarios[0].excluidoEm).toBeInstanceOf(Date);
  });
});
