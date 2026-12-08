import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  revalidatePath: vi.fn(),
  salvarPagina: vi.fn(async () => ({ versao: 2, tituloMudou: false })),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: m.revalidatePath }));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/sessao", () => ({ exigirPermissao: async () => ({ id: "u1", papel: "colaborador" }) }));
vi.mock("../servicos/paginas", () => ({ salvarPagina: m.salvarPagina }));

const { salvarPaginaAcao } = await import("./paginas");

beforeEach(() => m.revalidatePath.mockClear());

describe("salvarPaginaAcao", () => {
  // Sem isso, o botão Voltar do navegador mostra a cópia da página de antes do salvamento
  // (texto "sumido") e a próxima edição esbarra na versão antiga.
  it("invalida a página salva mesmo sem mudar o título", async () => {
    const r = await salvarPaginaAcao({ paginaId: "p1", versao: 1, titulo: "Daily", conteudo: { type: "doc" } });
    expect(r).toEqual({ ok: true, dados: { versao: 2 } });
    expect(m.revalidatePath).toHaveBeenCalledWith("/tarefas/paginas/p1");
  });

  it("com título novo, revalida também o menu", async () => {
    m.salvarPagina.mockResolvedValueOnce({ versao: 3, tituloMudou: true });
    await salvarPaginaAcao({ paginaId: "p1", versao: 2, titulo: "Novo", conteudo: { type: "doc" } });
    expect(m.revalidatePath).toHaveBeenCalledWith("/", "layout");
  });
});
