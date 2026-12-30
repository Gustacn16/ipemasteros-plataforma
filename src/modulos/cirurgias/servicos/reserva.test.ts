import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
const auditar = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auditoria", () => ({ registrarAuditoria: auditar }));

import { aplicarDataDaVenda, liberarVaga, reservarVaga, type Tx } from "./reserva";

type Linha = { id: string; vendaId: string; dataId: string | null; realizadaEm: Date | null };

/** Transação de mentira: uma data ("d1"), as cirurgias em memória e os dois SELECT ... FOR UPDATE. */
function preparar(o: { dia?: string; vagas?: number; cirurgias?: Partial<Linha>[]; produto?: { tipo: string; nome: string } } = {}) {
  const linhas: Linha[] = (o.cirurgias ?? []).map((c, i) => ({ id: `c${i}`, vendaId: `v${i}`, dataId: "d1", realizadaEm: null, ...c }));
  const dia = o.dia ?? "2099-01-23";
  const tx = {
    $queryRaw: async (sql: TemplateStringsArray, id: string) =>
      sql[0].includes("datas_cirurgia")
        ? id === "d1" ? [{ dia, vagas: o.vagas ?? 2 }] : []
        : linhas.filter((l) => l.dataId === id).map((l) => ({ venda_id: l.vendaId })),
    produto: { findUnique: async () => o.produto ?? { tipo: "paciente_modelo", nome: "Transplante Capilar" } },
    dataCirurgia: { findUnique: async () => ({ dia: new Date(`${dia}T00:00:00Z`) }) },
    cirurgia: {
      findUnique: async ({ where }: { where: { vendaId: string } }) => linhas.find((l) => l.vendaId === where.vendaId) ?? null,
      upsert: async ({ where, update }: { where: { vendaId: string }; update: { dataId: string } }) => {
        let l = linhas.find((x) => x.vendaId === where.vendaId);
        if (!l) linhas.push((l = { id: "nova", vendaId: where.vendaId, dataId: null, realizadaEm: null }));
        l.dataId = update.dataId;
        return l;
      },
      update: async ({ where, data }: { where: { id: string }; data: Partial<Linha> }) => Object.assign(linhas.find((l) => l.id === where.id)!, data),
    },
  };
  return { tx: tx as unknown as Tx, linhas };
}

beforeEach(() => auditar.mockClear());

describe("reservarVaga", () => {
  it("reserva, devolve o dia e audita sem dado pessoal", async () => {
    const { tx, linhas } = preparar();
    expect((await reservarVaga(tx, "u1", "nova-venda", "d1")).toISOString()).toBe("2099-01-23T00:00:00.000Z");
    expect(linhas[0]).toMatchObject({ vendaId: "nova-venda", dataId: "d1" });
    expect(auditar.mock.calls[0][0]).toMatchObject({ acao: "cirurgia.agendada", diff: { dia: "2099-01-23" } });
  });
  it("recusa data lotada, passada ou inexistente", async () => {
    await expect(reservarVaga(preparar({ cirurgias: [{}, {}] }).tx, "u1", "x", "d1")).rejects.toThrow("lotar");
    await expect(reservarVaga(preparar({ dia: "2020-01-01" }).tx, "u1", "x", "d1")).rejects.toThrow("já passou");
    await expect(reservarVaga(preparar().tx, "u1", "x", "outra")).rejects.toThrow("não encontrada");
  });
  it("quem já está na data lotada não perde a vaga", async () => {
    await expect(reservarVaga(preparar({ cirurgias: [{}, {}] }).tx, "u1", "v1", "d1")).resolves.toBeInstanceOf(Date);
    expect(auditar).not.toHaveBeenCalled();
  });
  it("cirurgia realizada não troca de data", async () => {
    const { tx } = preparar({ cirurgias: [{ dataId: "d0", realizadaEm: new Date() }] });
    await expect(reservarVaga(tx, "u1", "v0", "d1")).rejects.toThrow("já foi realizada");
  });
});

describe("aplicarDataDaVenda", () => {
  const venda = { vendaId: "v0", produtoId: "p1", atualId: "d1" };
  it("formulário sem o campo não mexe na vaga", async () => {
    const { tx, linhas } = preparar({ cirurgias: [{}] });
    expect(await aplicarDataDaVenda(tx, "u1", { ...venda, dataCirurgiaId: undefined })).toBeNull();
    expect(linhas[0].dataId).toBe("d1");
  });
  it("'definir depois' e troca para produto que não é cirurgia liberam a vaga", async () => {
    const a = preparar({ cirurgias: [{}] });
    await aplicarDataDaVenda(a.tx, "u1", { ...venda, dataCirurgiaId: null });
    expect(a.linhas[0].dataId).toBeNull();
    const b = preparar({ cirurgias: [{}], produto: { tipo: "curso_livre", nome: "Master FUE" } });
    await aplicarDataDaVenda(b.tx, "u1", { ...venda, dataCirurgiaId: "d1" });
    expect(b.linhas[0].dataId).toBeNull();
  });
  it("mesma data passada continua valendo ao editar a venda", async () => {
    const { tx } = preparar({ dia: "2020-01-01", cirurgias: [{ realizadaEm: new Date() }] });
    expect(await aplicarDataDaVenda(tx, "u1", { ...venda, dataCirurgiaId: "d1" })).toEqual(new Date("2020-01-01T00:00:00Z"));
  });
});

it("liberarVaga sem reserva não faz nada", async () => {
  await liberarVaga(preparar().tx, "u1", "ninguem");
  expect(auditar).not.toHaveBeenCalled();
});
