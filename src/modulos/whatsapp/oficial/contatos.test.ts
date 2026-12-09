import { beforeEach, describe, expect, it, vi } from "vitest";

type Linha = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const banco = vi.hoisted(() => {
  const estado = {
    alunos: [] as Record<string, any>[], // eslint-disable-line @typescript-eslint/no-explicit-any
    vendas: [] as Record<string, any>[], // eslint-disable-line @typescript-eslint/no-explicit-any
    contatos: [] as Record<string, any>[], // eslint-disable-line @typescript-eslint/no-explicit-any
    seq: 0,
    consultasContato: 0,
  };
  const prisma = {
    aluno: { findMany: async () => estado.alunos.filter((a) => a.telefone) },
    venda: { findMany: async () => estado.vendas.filter((v) => !v.excluidoEm && v.whatsappCliente) },
    contatoOficial: {
      findMany: async ({ where }: { where: { telefone: { in: string[] } } }) => {
        estado.consultasContato++;
        return estado.contatos.filter((c) => where.telefone.in.includes(c.telefone));
      },
      createMany: async ({ data }: { data: Linha[] }) => {
        for (const d of data) {
          if (estado.contatos.some((c) => c.telefone === d.telefone)) continue;
          estado.contatos.push({ id: `c${++estado.seq}`, alunoId: null, descadastradoEm: null, consentimentoMarketing: false, ...d });
        }
        return { count: data.length };
      },
      update: async ({ where, data }: { where: { id: string }; data: Linha }) => {
        Object.assign(estado.contatos.find((c) => c.id === where.id)!, data);
      },
    },
  };
  return { estado, prisma };
});

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({ prisma: banco.prisma }));

const { sincronizarContatos } = await import("./contatos");

beforeEach(() => {
  const e = banco.estado;
  e.alunos = []; e.vendas = []; e.contatos = []; e.seq = 0; e.consultasContato = 0;
});

describe("sincronizarContatos", () => {
  it("aluno e venda com o mesmo número viram 1 contato de origem aluno", async () => {
    banco.estado.alunos.push({ id: "a1", nome: "Ana", telefone: "62991234567" });
    banco.estado.vendas.push({ id: "v1", nomeCliente: "Ana S", whatsappCliente: "5562991234567", excluidoEm: null });
    const r = await sincronizarContatos();
    expect(r).toEqual({ criados: 1, atualizados: 0 });
    expect(banco.estado.contatos).toHaveLength(1);
    expect(banco.estado.contatos[0]).toMatchObject({ telefone: "5562991234567", origem: "aluno", alunoId: "a1", nome: "Ana" });
  });

  it("venda sozinha vira origem venda; venda excluída e número inválido ficam de fora", async () => {
    banco.estado.vendas.push(
      { id: "v1", nomeCliente: "Bia", whatsappCliente: "62981112222", excluidoEm: null },
      { id: "v2", nomeCliente: "Excluída", whatsappCliente: "62982223333", excluidoEm: new Date() },
      { id: "v3", nomeCliente: "Curto", whatsappCliente: "123", excluidoEm: null },
    );
    await sincronizarContatos();
    expect(banco.estado.contatos.map((c) => [c.telefone, c.origem])).toEqual([["5562981112222", "venda"]]);
  });

  it("não troca a origem de quem já é aluno, promove venda para aluno e nunca mexe em descadastro e consentimento", async () => {
    const quando = new Date("2026-01-01T00:00:00Z");
    banco.estado.contatos.push(
      { id: "k1", telefone: "5562991234567", nome: "Ana", origem: "aluno", alunoId: "a1", descadastradoEm: quando, consentimentoMarketing: true },
      { id: "k2", telefone: "5562981112222", nome: "Bia", origem: "venda", alunoId: null, descadastradoEm: quando, consentimentoMarketing: false },
    );
    banco.estado.vendas.push({ id: "v1", nomeCliente: "Ana V", whatsappCliente: "62991234567", excluidoEm: null });
    banco.estado.alunos.push({ id: "a2", nome: "Bia", telefone: "62981112222" });
    const r = await sincronizarContatos();
    expect(r).toEqual({ criados: 0, atualizados: 1 });
    expect(banco.estado.contatos[0]).toMatchObject({ origem: "aluno", alunoId: "a1", descadastradoEm: quando, consentimentoMarketing: true });
    expect(banco.estado.contatos[1]).toMatchObject({ origem: "aluno", alunoId: "a2", descadastradoEm: quando, consentimentoMarketing: false });
  });

  it("rodar de novo não cria nem atualiza nada", async () => {
    banco.estado.alunos.push({ id: "a1", nome: "Ana", telefone: "62991234567" });
    await sincronizarContatos();
    expect(await sincronizarContatos()).toEqual({ criados: 0, atualizados: 0 });
  });

  it("consulta os contatos existentes em lote, não um a um", async () => {
    for (let i = 0; i < 50; i++) banco.estado.alunos.push({ id: `a${i}`, nome: `Aluno ${i}`, telefone: `6299${String(1000000 + i)}` });
    await sincronizarContatos();
    expect(banco.estado.consultasContato).toBe(1);
    expect(banco.estado.contatos).toHaveLength(50);
  });
});
