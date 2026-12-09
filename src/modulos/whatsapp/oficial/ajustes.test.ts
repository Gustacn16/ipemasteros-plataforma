import { beforeEach, describe, expect, it, vi } from "vitest";
import { ErroNegocio } from "@/lib/erros";
import { ErroMeta } from "@/lib/meta-graph";
import { ErroPermissao } from "@/lib/permissoes";
import type { UsuarioAtual } from "@/lib/sessao";

const m = vi.hoisted(() => ({
  upsert: vi.fn(),
  findUnique: vi.fn(),
  auditoria: vi.fn(),
  gastoDoMes: vi.fn(),
  precosELimite: vi.fn(),
  lerConfigOficial: vi.fn(),
  inscreverApp: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({ prisma: { configuracaoWhatsapp: { upsert: m.upsert, findUnique: m.findUnique } } }));
vi.mock("@/lib/auditoria", () => ({ registrarAuditoria: m.auditoria }));
vi.mock("./disparos", () => ({ gastoDoMes: m.gastoDoMes, precosELimite: m.precosELimite }));
vi.mock("./cliente", () => ({
  lerConfigOficial: m.lerConfigOficial,
  criarClienteOficial: () => ({ inscreverApp: m.inscreverApp }),
}));

import { ligarWebhook, obterAjustesOficial, salvarAjustesOficial } from "./ajustes";

const gestor = { id: "u1", papel: "gestor" } as unknown as UsuarioAtual;
const comercial = { id: "u2", papel: "comercial" } as unknown as UsuarioAtual;
const OK = { precoUtilidadeUsd: "0,0068", precoMarketingUsd: "0,0625", limiteUsd: "50" };

beforeEach(() => {
  vi.resetAllMocks();
  vi.unstubAllEnvs();
  m.precosELimite.mockResolvedValue({ precos: { utilidade: 6800, marketing: 62500 }, limite: 50_000_000 });
  m.gastoDoMes.mockResolvedValue(1_500_000);
  m.findUnique.mockResolvedValue(null);
  m.lerConfigOficial.mockReturnValue({ token: "t", numeroId: "n", wabaId: "w" });
});

describe("salvarAjustesOficial", () => {
  it("grava em micro-US$ e audita só os valores", async () => {
    await salvarAjustesOficial(gestor, OK);
    const dados = { precoUtilidadeMicroUsd: 6800, precoMarketingMicroUsd: 62500, limiteOficialMicroUsd: 50_000_000, atualizadoPorId: "u1" };
    expect(m.upsert).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "unica" }, update: dados }));
    expect(m.auditoria).toHaveBeenCalledWith(
      expect.objectContaining({
        acao: "whatsapp.oficial.ajustes",
        diff: { precoUtilidadeMicroUsd: 6800, precoMarketingMicroUsd: 62500, limiteOficialMicroUsd: 50_000_000 },
      }),
    );
  });

  it("preço de 2 US$ é recusado", async () => {
    await expect(salvarAjustesOficial(gestor, { ...OK, precoUtilidadeUsd: 2 })).rejects.toBeInstanceOf(ErroNegocio);
    expect(m.upsert).not.toHaveBeenCalled();
  });

  it("preço negativo, limite acima de 500 e texto inválido são recusados", async () => {
    await expect(salvarAjustesOficial(gestor, { ...OK, precoMarketingUsd: -1 })).rejects.toBeInstanceOf(ErroNegocio);
    await expect(salvarAjustesOficial(gestor, { ...OK, limiteUsd: 501 })).rejects.toBeInstanceOf(ErroNegocio);
    await expect(salvarAjustesOficial(gestor, { ...OK, limiteUsd: "abc" })).rejects.toBeInstanceOf(ErroNegocio);
    expect(m.upsert).not.toHaveBeenCalled();
  });

  it("texto vazio e zero são recusados (preço e limite)", async () => {
    await expect(salvarAjustesOficial(gestor, { ...OK, precoUtilidadeUsd: "" })).rejects.toBeInstanceOf(ErroNegocio);
    await expect(salvarAjustesOficial(gestor, { ...OK, limiteUsd: "  " })).rejects.toBeInstanceOf(ErroNegocio);
    await expect(salvarAjustesOficial(gestor, { ...OK, precoMarketingUsd: "0" })).rejects.toBeInstanceOf(ErroNegocio);
    await expect(salvarAjustesOficial(gestor, { ...OK, precoUtilidadeUsd: 0 })).rejects.toBeInstanceOf(ErroNegocio);
    await expect(salvarAjustesOficial(gestor, { ...OK, limiteUsd: "0" })).rejects.toBeInstanceOf(ErroNegocio);
    await expect(salvarAjustesOficial(gestor, { ...OK, limiteUsd: "0,0" })).rejects.toBeInstanceOf(ErroNegocio);
  });

  it("comercial não pode", async () => {
    await expect(salvarAjustesOficial(comercial, OK)).rejects.toBeInstanceOf(ErroPermissao);
  });
});

describe("obterAjustesOficial", () => {
  it("devolve preços, limite, gasto, estado e se o webhook está pronto", async () => {
    vi.stubEnv("WHATSAPP_OFICIAL_APP_SECRET", "s");
    vi.stubEnv("WHATSAPP_OFICIAL_VERIFICACAO", "v");
    m.findUnique.mockResolvedValue({ estadoOficial: { nome: "IPE", telefone: "+55 62 9", qualidade: "GREEN", limiteTier: "TIER_1K", lidoEm: "2026-12-09T10:00:00.000Z" } });
    const a = await obterAjustesOficial(gestor);
    expect(a).toMatchObject({
      configurada: true,
      webhookPronto: true,
      precos: { utilidade: 6800, marketing: 62500 },
      limiteMicroUsd: 50_000_000,
      gastoDoMesMicroUsd: 1_500_000,
      estado: { nome: "IPE", qualidade: "GREEN", limiteTier: "TIER_1K" },
    });
  });

  it("sem variáveis: não configurada, webhook não pronto, sem estado", async () => {
    vi.stubEnv("WHATSAPP_OFICIAL_APP_SECRET", "");
    vi.stubEnv("WHATSAPP_OFICIAL_VERIFICACAO", "v");
    m.lerConfigOficial.mockReturnValue(null);
    const a = await obterAjustesOficial(gestor);
    expect(a).toMatchObject({ configurada: false, webhookPronto: false, estado: null });
  });

  it("comercial não pode", async () => {
    await expect(obterAjustesOficial(comercial)).rejects.toBeInstanceOf(ErroPermissao);
  });
});

describe("ligarWebhook", () => {
  it("inscreve o app e audita", async () => {
    await ligarWebhook(gestor);
    expect(m.inscreverApp).toHaveBeenCalledTimes(1);
    expect(m.auditoria).toHaveBeenCalledWith(expect.objectContaining({ acao: "whatsapp.oficial.webhook", usuarioId: "u1" }));
  });

  it("sem configuração, erro de negócio e nada chamado", async () => {
    m.lerConfigOficial.mockReturnValue(null);
    await expect(ligarWebhook(gestor)).rejects.toBeInstanceOf(ErroNegocio);
    expect(m.inscreverApp).not.toHaveBeenCalled();
  });

  it("erro da Meta vira erro de negócio e não audita", async () => {
    m.inscreverApp.mockRejectedValue(new ErroMeta("O token da Meta venceu ou foi revogado.", 190));
    await expect(ligarWebhook(gestor)).rejects.toThrow("O token da Meta venceu");
    expect(m.auditoria).not.toHaveBeenCalled();
  });

  it("comercial não pode", async () => {
    await expect(ligarWebhook(comercial)).rejects.toBeInstanceOf(ErroPermissao);
  });
});
