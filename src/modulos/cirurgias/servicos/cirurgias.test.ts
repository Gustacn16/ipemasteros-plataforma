import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auditoria", () => ({ registrarAuditoria: vi.fn() }));
const banco = vi.hoisted(() => ({ venda: { findMany: vi.fn(), findFirst: vi.fn() }, dataCirurgia: { findMany: vi.fn() }, $transaction: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: banco }));

import type { UsuarioAtual } from "@/lib/sessao";
import { definirData, painelCirurgias } from "./cirurgias";

const ator = (papel: string, id = "u1") => ({ id, papel, nome: "Teste" }) as unknown as UsuarioAtual;
const venda = (id: string, produto: string, vendedorId = "u1") => ({
  id,
  nomeCliente: `Cliente ${id}`,
  whatsappCliente: null,
  vendedorId,
  dataVenda: new Date("2026-12-01T00:00:00Z"),
  dataEntrega: null,
  entrada: 500,
  valorTotal: 5500,
  produto: { nome: produto, tipo: "paciente_modelo" },
  cirurgia: null,
});

beforeEach(() => {
  vi.clearAllMocks();
  banco.dataCirurgia.findMany.mockResolvedValue([]);
  banco.$transaction.mockImplementation((f: (tx: typeof banco) => unknown) => f(banco));
});

describe("painelCirurgias", () => {
  it("só entra transplante, sem busca por texto no banco", async () => {
    banco.venda.findMany.mockResolvedValue([venda("a", "TRANSPLANTE Capilar"), venda("b", "Tratamento Capilar"), venda("c", "Transplante Capilar de Sobrancelha")]);
    const { pacientes } = await painelCirurgias(ator("admin"));
    expect(pacientes.map((p) => p.vendaId)).toEqual(["a", "c"]);
    expect(pacientes[0]).toMatchObject({ situacao: "sem_data", valores: { total: "5500.00", recebido: "500.00", falta: "5000.00" } });
    // O LIKE do Prisma dá erro no banco da Hostinger e derrubava a página.
    expect(JSON.stringify(banco.venda.findMany.mock.calls[0][0].where)).not.toContain("contains");
  });
  it("vendedor não vê valores das vendas dos outros", async () => {
    banco.venda.findMany.mockResolvedValue([venda("a", "Transplante Capilar"), venda("b", "Transplante Capilar", "outro")]);
    const { pacientes } = await painelCirurgias(ator("comercial"));
    expect(pacientes.map((p) => p.valores !== null)).toEqual([true, false]);
  });
});

it("definirData recusa venda que não é cirurgia", async () => {
  banco.venda.findFirst.mockResolvedValue({ id: "b", vendedorId: "u1", produto: { nome: "Tratamento Capilar", tipo: "paciente_modelo" } });
  await expect(definirData(ator("admin"), "b", "d1")).rejects.toThrow("Não encontrado");
});
