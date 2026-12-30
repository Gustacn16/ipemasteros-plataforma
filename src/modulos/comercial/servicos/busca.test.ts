import { beforeEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const banco = vi.hoisted(() => {
  const tabela = () => ({ findMany: vi.fn(), findFirst: vi.fn(), aggregate: vi.fn() });
  return { produto: tabela(), contaAnuncio: tabela(), campanhaAnuncio: tabela(), importacaoAnuncios: tabela(), venda: tabela(), metricaDiariaAnuncio: tabela(), metricaDiariaCriativo: tabela() };
});
vi.mock("@/lib/prisma", () => ({ prisma: banco }));

import type { UsuarioAtual } from "@/lib/sessao";
import { obterMidia } from "./dashboard-midia";
import { listarProdutos } from "./produtos";

const admin = { id: "u1", papel: "admin", nome: "Teste" } as unknown as UsuarioAtual;

beforeEach(() => {
  for (const t of Object.values(banco)) {
    t.findMany.mockReset().mockResolvedValue([]);
    t.findFirst.mockReset().mockResolvedValue(null);
    t.aggregate.mockReset().mockResolvedValue({ _sum: { valorTotal: null }, _count: 0 });
  }
});

it("produtos: acha pelo nome sem diferenciar maiúscula nem acento; sem busca, traz todos", async () => {
  const p = (id: string, nome: string) => ({ id, nome, ofertas: [], _count: { ofertas: 0, links: 0 } });
  banco.produto.findMany.mockResolvedValue([p("a", "Transplante Capilar"), p("b", "Pós-Graduação em Psiquiatria")]);
  const ids = async (busca?: string) => (await listarProdutos(admin, { situacao: "ativos", busca })).map((x) => x.id);
  expect(await ids("TRANSPLANTE")).toEqual(["a"]);
  expect(await ids("pos-graduacao")).toEqual(["b"]);
  expect(await ids()).toEqual(["a", "b"]);
  expect(await ids("nada")).toEqual([]);
});

it("mídia: a busca vira a lista de campanhas achadas", async () => {
  const c = (id: string, nome: string) => ({ id, nome, contaId: "x", status: "ACTIVE", conta: { nome: "Conta" } });
  banco.campanhaAnuncio.findMany.mockResolvedValue([c("c1", "Captação Médicos"), c("c2", "Pacientes")]);
  await obterMidia(admin, { mes: "2026-12", busca: "captacao", campanhas: [] } as unknown as Parameters<typeof obterMidia>[1]);
  expect(banco.metricaDiariaAnuncio.findMany.mock.calls[0]![0].where.campanha.id).toEqual({ in: ["c1"] });
});
