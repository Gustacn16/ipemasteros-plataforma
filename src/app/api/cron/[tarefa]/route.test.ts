import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  criarLoteDoDia: vi.fn(),
  criarLoteAvaliacoes: vi.fn(),
  gerarRascunhosDaSemana: vi.fn(),
  conferirEventosMudados: vi.fn(),
  dispararAvisosDaHora: vi.fn(),
  fotoDiaria: vi.fn(),
  iniciarColeta: vi.fn(),
  enviarLoteOficial: vi.fn(),
  sincronizarOficialSeVencido: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/modulos/comercial/servicos/importacao-meta", () => ({ importarMetaAds: vi.fn() }));
vi.mock("@/modulos/conteudo/servicos/atualizacao-instagram", () => ({ atualizarInstagram: vi.fn() }));
vi.mock("@/modulos/whatsapp/servicos/metricas", () => ({ recalcularMetricas: vi.fn() }));
vi.mock("@/modulos/whatsapp/servicos/limpeza", () => ({ limparWhatsapp: vi.fn() }));
vi.mock("@/modulos/whatsapp/servicos/lote-ia", () => ({ coletarLotes: vi.fn(), criarLoteDoDia: mocks.criarLoteDoDia }));
vi.mock("@/modulos/whatsapp/servicos/lote-avaliacao", () => ({ criarLoteAvaliacoes: mocks.criarLoteAvaliacoes }));
vi.mock("@/modulos/whatsapp/servicos/avisos-rascunho", () => ({ gerarRascunhosDaSemana: mocks.gerarRascunhosDaSemana }));
vi.mock("@/modulos/whatsapp/servicos/avisos-envio", () => ({
  conferirEventosMudados: mocks.conferirEventosMudados,
  dispararAvisosDaHora: mocks.dispararAvisosDaHora,
}));
vi.mock("@/modulos/whatsapp/oficial/envio", () => ({
  enviarLoteOficial: mocks.enviarLoteOficial,
  sincronizarOficialSeVencido: mocks.sincronizarOficialSeVencido,
}));
vi.mock("@/modulos/nexu/servicos/limpeza", () => ({ limparConversasAntigas: vi.fn() }));
vi.mock("@/modulos/espiao/servicos/coleta", () => ({ iniciarColeta: mocks.iniciarColeta, fotoDiaria: mocks.fotoDiaria }));
vi.mock("@/modulos/espiao/servicos/limpeza", () => ({ limparEspiaoAntigo: vi.fn(async () => ({})) }));

import { GET } from "./route";

const chamar = (tarefa: string) =>
  GET(new Request("http://x/api/cron/" + tarefa, { headers: { authorization: "Bearer s3gredo" } }), {
    params: Promise.resolve({ tarefa }),
  } as Parameters<typeof GET>[1]);

const SEM_CONFIG = { configurada: false, enviados: 0, falhas: 0, presos: 0, foraDoHorario: false, limiteAtingido: false };

beforeEach(() => {
  process.env.CRON_SECRET = "s3gredo";
  mocks.criarLoteDoDia.mockReset();
  mocks.criarLoteAvaliacoes.mockReset();
  mocks.gerarRascunhosDaSemana.mockReset();
  mocks.conferirEventosMudados.mockReset();
  mocks.dispararAvisosDaHora.mockReset();
  mocks.fotoDiaria.mockReset();
  mocks.iniciarColeta.mockReset();
  mocks.enviarLoteOficial.mockReset().mockResolvedValue(SEM_CONFIG);
  mocks.sincronizarOficialSeVencido.mockReset().mockResolvedValue({ sincronizou: false });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("cron ia-whatsapp", () => {
  it("roda os resumos e depois as avaliações", async () => {
    const ordem: string[] = [];
    mocks.criarLoteDoDia.mockImplementation(async () => (ordem.push("resumos"), { criado: true, pedidos: 2, semVerba: 0 }));
    mocks.criarLoteAvaliacoes.mockImplementation(async () => (ordem.push("avaliacoes"), { criado: true, pedidos: 3, semVerba: 1 }));
    const r = await chamar("ia-whatsapp");
    expect(await r.json()).toEqual({
      ok: true,
      resumos: { criado: true, pedidos: 2, semVerba: 0 },
      avaliacoes: { criado: true, pedidos: 3, semVerba: 1 },
    });
    expect(ordem).toEqual(["resumos", "avaliacoes"]);
  });

  it("roda as avaliações mesmo quando os resumos lançam erro (o log leva só o nome do erro)", async () => {
    mocks.criarLoteDoDia.mockRejectedValue(new Error("segredo do banco"));
    mocks.criarLoteAvaliacoes.mockResolvedValue({ criado: true, pedidos: 1, semVerba: 0 });
    const r = await chamar("ia-whatsapp");
    const corpo = await r.json();
    expect(corpo).toMatchObject({ ok: true, avaliacoes: { criado: true, pedidos: 1 } });
    expect(corpo.resumos).toMatchObject({ criado: false, motivo: "erro" });
    expect(mocks.criarLoteAvaliacoes).toHaveBeenCalledTimes(1);
    expect(console.error).toHaveBeenCalledWith(expect.any(String), "Error");
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("segredo");
  });
});

describe("cron envios-whatsapp", () => {
  it("roda rascunhos, conferência e disparo, nessa ordem, e devolve só contagens", async () => {
    const ordem: string[] = [];
    mocks.gerarRascunhosDaSemana.mockImplementation(async () => (ordem.push("rascunhos"), { criados: 1, jaExistiam: 0 }));
    mocks.conferirEventosMudados.mockImplementation(async () => (ordem.push("conferir"), { voltaram: 0, interrompidos: 0 }));
    mocks.dispararAvisosDaHora.mockImplementation(async () => (ordem.push("disparar"), { avisos: 1, comandos: 2, semNumero: 0, acimaDoLimite: 0, atrasados: 0 }));
    const r = await chamar("envios-whatsapp");
    expect(await r.json()).toEqual({
      ok: true,
      rascunhos: { criados: 1, jaExistiam: 0 },
      eventos: { voltaram: 0, interrompidos: 0 },
      envios: { avisos: 1, comandos: 2, semNumero: 0, acimaDoLimite: 0, atrasados: 0 },
      oficial: SEM_CONFIG,
    });
    expect(ordem).toEqual(["rascunhos", "conferir", "disparar"]);
  });

  it("falha nos rascunhos não segura os envios", async () => {
    mocks.gerarRascunhosDaSemana.mockRejectedValue(new Error("texto secreto"));
    mocks.conferirEventosMudados.mockResolvedValue({ voltaram: 0, interrompidos: 0 });
    mocks.dispararAvisosDaHora.mockResolvedValue({ avisos: 0, comandos: 0, semNumero: 0, acimaDoLimite: 0, atrasados: 0 });
    const corpo = await (await chamar("envios-whatsapp")).json();
    expect(corpo.rascunhos).toMatchObject({ motivo: "erro" });
    expect(mocks.dispararAvisosDaHora).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("secreto");
  });

  it("falha na conferência não dispara nada e responde ok:false com o que já foi feito, sem a mensagem", async () => {
    mocks.gerarRascunhosDaSemana.mockResolvedValue({ criados: 0, jaExistiam: 0 });
    mocks.conferirEventosMudados.mockRejectedValue(new Error("jid 1203@g.us"));
    const r = await chamar("envios-whatsapp");
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: false, rascunhos: { criados: 0, jaExistiam: 0 }, oficial: SEM_CONFIG });
    expect(mocks.dispararAvisosDaHora).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith(expect.any(String), "Error");
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("1203");
  });

  it("a API oficial roda depois dos avisos, mesmo quando eles falham", async () => {
    const ordem: string[] = [];
    mocks.gerarRascunhosDaSemana.mockResolvedValue({ criados: 0, jaExistiam: 0 });
    mocks.conferirEventosMudados.mockImplementation(async () => (ordem.push("conferir"), Promise.reject(new Error("x"))));
    mocks.enviarLoteOficial.mockImplementation(async () => (ordem.push("oficial"), { ...SEM_CONFIG, configurada: true, enviados: 2 }));
    mocks.sincronizarOficialSeVencido.mockImplementation(async () => (ordem.push("sincronizar"), { sincronizou: true }));
    const corpo = await (await chamar("envios-whatsapp")).json();
    expect(corpo.ok).toBe(false);
    expect(corpo.oficial).toMatchObject({ configurada: true, enviados: 2 });
    expect(ordem).toEqual(["conferir", "oficial", "sincronizar"]);
  });

  it("falha na API oficial não muda o resultado dos avisos e não vaza a mensagem", async () => {
    mocks.gerarRascunhosDaSemana.mockResolvedValue({ criados: 0, jaExistiam: 0 });
    mocks.conferirEventosMudados.mockResolvedValue({ voltaram: 0, interrompidos: 0 });
    mocks.dispararAvisosDaHora.mockResolvedValue({ avisos: 1, comandos: 0, semNumero: 0, acimaDoLimite: 0, atrasados: 0 });
    mocks.enviarLoteOficial.mockRejectedValue(new Error("telefone 5561999990001"));
    const corpo = await (await chamar("envios-whatsapp")).json();
    expect(corpo).toMatchObject({ ok: true, envios: { avisos: 1 }, oficial: { erro: true } });
    expect(mocks.sincronizarOficialSeVencido).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("5561");
  });
});

describe("cron espiao", () => {
  it("faz a leitura diária e espera a coleta terminar dentro da chamada", async () => {
    const ordem: string[] = [];
    mocks.fotoDiaria.mockImplementation(async () => (ordem.push("diaria"), { lidos: 5, falhas: 0 }));
    mocks.iniciarColeta.mockImplementation(async () => {
      ordem.push("inicio");
      return { coletaId: "c1", iniciou: true, execucao: new Promise((r) => setTimeout(() => (ordem.push("fim"), r("concluida")), 5)) };
    });
    const r = await chamar("espiao");
    expect(await r.json()).toEqual({ ok: true, diaria: { lidos: 5, falhas: 0 }, iniciou: true, motivo: null, status: "concluida" });
    expect(ordem).toEqual(["diaria", "inicio", "fim"]);
  });

  it("leitura diária com erro não impede a coleta", async () => {
    mocks.fotoDiaria.mockRejectedValue(new Error("token abc"));
    mocks.iniciarColeta.mockResolvedValue({ coletaId: null, iniciou: false, motivo: "recente" });
    const r = await chamar("espiao");
    expect(await r.json()).toEqual({ ok: true, diaria: null, iniciou: false, motivo: "recente", status: null });
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("abc");
  });
});
