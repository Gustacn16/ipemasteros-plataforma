import { beforeEach, describe, expect, it, vi } from "vitest";
import { ErroPermissao } from "@/lib/permissoes";
import type { UsuarioAtual } from "@/lib/sessao";

const m = vi.hoisted(() => ({
  listarNumeros: vi.fn(),
  semRespostaAgora: vi.fn(),
  resumoDaSemana: vi.fn(),
  listarLeads: vi.fn(),
  listarVendasCs: vi.fn(),
  listarAvisos: vi.fn(),
  listarDisparos: vi.fn(),
  lerEstadoOficial: vi.fn(),
  lerConfigOficial: vi.fn(),
  contarNovasCrm: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("./numeros", () => ({ listarNumeros: m.listarNumeros }));
vi.mock("./painel-atendimento", () => ({
  semRespostaAgora: m.semRespostaAgora,
  resumoDaSemana: m.resumoDaSemana,
}));
vi.mock("./leads", () => ({ listarLeads: m.listarLeads }));
vi.mock("./avisos", () => ({ listarAvisos: m.listarAvisos }));
vi.mock("../oficial/disparos", () => ({ listarDisparos: m.listarDisparos }));
vi.mock("../oficial/crm", () => ({ contarNovasCrm: m.contarNovasCrm }));
vi.mock("../oficial/ajustes", () => ({ lerEstadoOficial: m.lerEstadoOficial }));
vi.mock("../oficial/cliente", () => ({ lerConfigOficial: m.lerConfigOficial }));
vi.mock("./cs", () => ({ listarVendasCs: m.listarVendasCs }));

import { panoramaWhatsapp } from "./visao-geral";

const gestor = { id: "u1", papel: "admin" } as unknown as UsuarioAtual;
const AGORA = new Date("2026-11-24T15:00:00.000Z");
const lead = (
  temperatura: string,
  situacaoLead: string | null = "em_conversa",
) => ({ temperatura, situacaoLead });

beforeEach(() => {
  vi.resetAllMocks();
  m.listarNumeros.mockResolvedValue([
    {
      id: "n1",
      nome: "Vendas 1",
      time: "comercial",
      dono: "Ana",
      estado: "conectado",
      rotulo: "Conectado",
      conectadoEm: new Date("2026-11-20T10:00:00Z"),
      ultimoSinalEm: new Date("2026-11-24T14:00:00Z"),
    },
    {
      id: "n2",
      nome: "Vendas 2",
      time: "comercial",
      dono: null,
      estado: "desconectado",
      rotulo: "Desconectado",
      conectadoEm: new Date("2026-11-01T10:00:00Z"),
      ultimoSinalEm: new Date("2026-11-22T14:00:00Z"),
    },
  ]);
  m.semRespostaAgora.mockResolvedValue([
    { numeroId: "n1" },
    { numeroId: "n1" },
  ]);
  m.resumoDaSemana.mockResolvedValue([
    { numeroId: "n1", conversas: 12, semRespostaAgora: 2, notaDecimos: 74 },
    { numeroId: "n2", conversas: 0, semRespostaAgora: 0, notaDecimos: null },
  ]);
  m.listarLeads.mockResolvedValue({ itens: [] });
  m.listarVendasCs.mockResolvedValue({
    semNumeroCs: false,
    vendas: [],
    medianaSeg: null,
    aguardando: 3,
  });
  m.listarAvisos.mockResolvedValue([]);
  m.listarDisparos.mockResolvedValue([]);
  m.lerEstadoOficial.mockResolvedValue(null);
  m.contarNovasCrm.mockResolvedValue(4);
  m.lerConfigOficial.mockReturnValue({
    token: "t",
    numeroId: "n",
    wabaId: "w",
  });
});

const HORA = 3_600_000;
const aviso = (
  id: string,
  situacao: string,
  horas: number,
  titulo: string | null = "Aula aberta",
  grupos = 2,
) => ({
  id,
  situacao,
  agendadoPara: new Date(AGORA.getTime() + horas * HORA),
  evento: titulo ? { titulo } : null,
  grupos: Array.from({ length: grupos }, (_, i) => ({ conversaId: `g${i}` })),
});

describe("panoramaWhatsapp", () => {
  it("exige whatsapp:ver_equipe", async () => {
    await expect(
      panoramaWhatsapp(
        { id: "u2", papel: "comercial" } as unknown as UsuarioAtual,
        AGORA,
      ),
    ).rejects.toBeInstanceOf(ErroPermissao);
  });

  it("junta números, métricas da semana e atenção", async () => {
    const p = await panoramaWhatsapp(gestor, AGORA);
    expect(p.numeros[0].conversasSemana).toBe(12);
    expect(p.numeros[0].semRespostaAgora).toBe(2);
    expect(p.numeros[0].desde).toEqual(new Date("2026-11-20T10:00:00Z"));
    expect(p.numeros[1].desde).toEqual(new Date("2026-11-22T14:00:00Z"));
    expect(p.atencao.desconectados).toBe(1);
    expect(p.atencao.semRespostaAgora).toBe(2);
    expect(p.atencao.csAguardando).toBe(3);
    expect(m.listarVendasCs).toHaveBeenCalledWith(
      gestor,
      new Date("2026-11-01T03:00:00.000Z"),
      AGORA,
      AGORA,
      { incluirAguardandoAnteriores: true },
    );
  });

  it("conta só quentes e mornos ainda abertos", async () => {
    m.listarLeads.mockResolvedValue({
      itens: [
        lead("quente"),
        lead("quente"),
        lead("quente", "fechou"),
        lead("morno"),
        lead("morno", null),
        lead("frio"),
        lead("frio"),
        lead("frio"),
        lead("frio"),
      ],
    });
    const p = await panoramaWhatsapp(gestor, AGORA);
    expect(p.oportunidades).toMatchObject({ quentes: 2, mornos: 2 });
    expect(p.numerosFalhou).toBe(false);
    expect(p.atencao.semRespostaFalhou).toBe(false);
  });

  it("falha em listarLeads zera só as oportunidades", async () => {
    m.listarLeads.mockRejectedValue(new Error("falhou"));
    const p = await panoramaWhatsapp(gestor, AGORA);
    expect(p.oportunidades).toBeNull();
    expect(p.numeros).toHaveLength(2);
    expect(p.atencao.csAguardando).toBe(3);
  });

  it("sem avaliações ontem: semAvaliacoes, não zero", async () => {
    m.listarLeads.mockResolvedValue({ itens: [] });
    expect((await panoramaWhatsapp(gestor, AGORA)).oportunidades).toEqual({
      semAvaliacoes: true,
    });
  });

  it("falha em semRespostaAgora marca semRespostaFalhou", async () => {
    m.semRespostaAgora.mockRejectedValue(new Error("falhou"));
    const p = await panoramaWhatsapp(gestor, AGORA);
    expect(p.atencao.semRespostaFalhou).toBe(true);
    expect(p.numerosFalhou).toBe(false);
    expect(p.numeros).toHaveLength(2);
  });

  it("falha em listarNumeros marca numerosFalhou", async () => {
    m.listarNumeros.mockRejectedValue(new Error("falhou"));
    const p = await panoramaWhatsapp(gestor, AGORA);
    expect(p.numerosFalhou).toBe(true);
    expect(p.numeros).toEqual([]);
    expect(p.atencao.semRespostaFalhou).toBe(false);
  });

  it("sem número de CS, csAguardando é null", async () => {
    m.listarVendasCs.mockResolvedValue({
      semNumeroCs: true,
      vendas: [],
      medianaSeg: null,
      aguardando: 0,
    });
    expect(
      (await panoramaWhatsapp(gestor, AGORA)).atencao.csAguardando,
    ).toBeNull();
  });

  describe("avisos", () => {
    it("consulta as janelas certas e lista até 5 aprovados/enviando, inclusive já passados", async () => {
      m.listarAvisos.mockImplementation(async (_a: unknown, de: Date) =>
        de.getTime() === AGORA.getTime() - HORA * 24
          ? [
              aviso("a1", "aprovado", 30),
              aviso("a2", "enviando", -2, null, 3),
              aviso("a4", "concluido", 5),
              aviso("a5", "rascunho", 10),
              ...[1, 2, 3, 4, 5].map((i) => aviso(`b${i}`, "aprovado", 40 + i)),
            ]
          : [
              aviso("r1", "rascunho", -48),
              aviso("r2", "rascunho", 10),
              aviso("r3", "rascunho", 24 * 20),
              aviso("x", "aprovado", 3),
            ],
      );
      const p = await panoramaWhatsapp(gestor, AGORA);
      expect(m.listarAvisos).toHaveBeenCalledWith(
        gestor,
        new Date(AGORA.getTime() - 24 * HORA),
        new Date(AGORA.getTime() + 7 * 24 * HORA),
      );
      expect(m.listarAvisos).toHaveBeenCalledWith(
        gestor,
        new Date(AGORA.getTime() - 30 * 24 * HORA),
        new Date(AGORA.getTime() + 30 * 24 * HORA),
      );
      expect(p.avisos?.falhou).toBe(false);
      expect(p.avisos?.rascunhos).toBe(3);
      expect(p.avisos?.proximos).toHaveLength(5);
      expect(p.avisos?.proximos[0]).toMatchObject({
        id: "a2",
        titulo: "Aviso avulso",
        grupos: 3,
      });
      expect(p.avisos?.proximos[1].id).toBe("a1");
    });

    it("falha em listarAvisos marca avisos.falhou sem derrubar o resto", async () => {
      m.listarAvisos.mockRejectedValue(new Error("falhou"));
      const p = await panoramaWhatsapp(gestor, AGORA);
      expect(p.avisos).toEqual({ falhou: true, proximos: [], rascunhos: 0 });
      expect(p.numeros).toHaveLength(2);
    });

    it("sem whatsapp:avisos, avisos é null e nem consulta", async () => {
      const p = await panoramaWhatsapp(gestor, AGORA, { comAvisos: false });
      expect(p.avisos).toBeNull();
      expect(m.listarAvisos).not.toHaveBeenCalled();
    });
  });

  describe("oficial", () => {
    const disparo = (
      id: string,
      situacao: string,
      horas: number,
      falhas = 0,
      total = 10,
    ) => ({
      id,
      titulo: `Disparo ${id}`,
      situacao,
      agendadoPara: new Date(AGORA.getTime() + horas * HORA),
      contagens: { total, falhas },
    });
    const estado = {
      nome: "IPE",
      telefone: "+55 62 90000-0000",
      qualidade: "GREEN",
      limiteTier: "TIER_1K",
      lidoEm: "2026-11-24T14:00:00.000Z",
    };

    it("traz estado, disparos com falha e próximos (aprovado/enviando, até 7 dias)", async () => {
      m.lerEstadoOficial.mockResolvedValue(estado);
      m.listarDisparos.mockResolvedValue([
        disparo("d1", "aprovado", 30, 0, 40),
        disparo("d2", "concluido", -50, 3),
        disparo("d3", "enviando", -2, 1, 12),
        disparo("d4", "rascunho", 5),
        disparo("d5", "aprovado", 24 * 9),
      ]);
      const p = await panoramaWhatsapp(gestor, AGORA);
      expect(p.oficial).toEqual({
        falhou: false,
        configurada: true,
        estado,
        disparosComFalha: 2,
        proximos: [
          {
            id: "d3",
            titulo: "Disparo d3",
            agendadoPara: new Date(AGORA.getTime() - 2 * HORA),
            pessoas: 12,
          },
          {
            id: "d1",
            titulo: "Disparo d1",
            agendadoPara: new Date(AGORA.getTime() + 30 * HORA),
            pessoas: 40,
          },
        ],
      });
    });

    it("sem as variáveis, configurada é false", async () => {
      m.lerConfigOficial.mockReturnValue(null);
      const p = await panoramaWhatsapp(gestor, AGORA);
      expect(p.oficial).toMatchObject({
        falhou: false,
        configurada: false,
        estado: null,
        disparosComFalha: 0,
        proximos: [],
      });
    });

    it("falha na consulta dos disparos vira falhou:true e o resto continua", async () => {
      m.listarDisparos.mockRejectedValue(new Error("falhou"));
      const p = await panoramaWhatsapp(gestor, AGORA);
      expect(p.oficial).toEqual({ falhou: true });
      expect(p.numeros).toHaveLength(2);
      expect(p.atencao.csAguardando).toBe(3);
    });

    it("sem whatsapp:oficial, oficial é null e nem consulta", async () => {
      const p = await panoramaWhatsapp(gestor, AGORA, { comOficial: false });
      expect(p.oficial).toBeNull();
      expect(m.listarDisparos).not.toHaveBeenCalled();
      expect(m.contarNovasCrm).not.toHaveBeenCalled();
      expect(p.novasCrm).toBeNull();
    });

    it("traz as respostas novas do CRM; se a contagem falha, vira null e o resto continua", async () => {
      expect((await panoramaWhatsapp(gestor, AGORA)).novasCrm).toBe(4);
      m.contarNovasCrm.mockRejectedValue(new Error("falhou"));
      const p = await panoramaWhatsapp(gestor, AGORA);
      expect(p.novasCrm).toBeNull();
      expect(p.numeros).toHaveLength(2);
    });
  });
});
