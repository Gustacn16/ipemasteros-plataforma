import { describe, expect, it, vi } from "vitest";
import { BASE_GRAPH, ErroMeta } from "@/lib/meta-graph";
import { corpoModeloMeta, criarClienteOficial, lerConfigOficial, traduzirErroOficial } from "./cliente";

const config = { token: "T", numeroId: "1400073463200537", wabaId: "W1" };
const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });

describe("lerConfigOficial", () => {
  it("devolve null se faltar variável", () => {
    expect(lerConfigOficial({})).toBeNull();
    expect(lerConfigOficial({ WHATSAPP_OFICIAL_TOKEN: "T", WHATSAPP_OFICIAL_NUMERO_ID: "1" })).toBeNull();
  });
  it("devolve o objeto com as três", () => {
    expect(
      lerConfigOficial({ WHATSAPP_OFICIAL_TOKEN: "T", WHATSAPP_OFICIAL_NUMERO_ID: "1", WHATSAPP_OFICIAL_WABA_ID: " 2\n" }),
    ).toEqual({ token: "T", numeroId: "1", wabaId: "2" });
  });
});

describe("enviarModelo", () => {
  it("faz POST com Bearer e devolve o wamid", async () => {
    const f = vi.fn(async () => json({ messages: [{ id: "wamid.X" }] }));
    const c = criarClienteOficial(config, f as unknown as typeof fetch);
    const r = await c.enviarModelo("5511999990000", { nome: "aviso", idioma: "pt_BR" }, [{ type: "body" }]);
    expect(r).toEqual({ wamid: "wamid.X" });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${BASE_GRAPH}/1400073463200537/messages`);
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer T");
    expect(JSON.parse(init.body as string)).toEqual({
      messaging_product: "whatsapp",
      to: "5511999990000",
      type: "template",
      template: { name: "aviso", language: { code: "pt_BR" }, components: [{ type: "body" }] },
    });
  });
  it("traduz erro da Meta sem vazar o token", async () => {
    const f = vi.fn(async () => json({ error: { code: 131026, message: "token T falhou" } }, 400));
    const c = criarClienteOficial(config, f as unknown as typeof fetch);
    const e = await c.enviarModelo("55", { nome: "a", idioma: "pt_BR" }, []).catch((x) => x);
    expect(e).toBeInstanceOf(ErroMeta);
    expect(e.message).toBe("Este número não tem WhatsApp.");
    expect(e.message).not.toContain("T falhou");
  });
  it("fetch que lança vira ErroMeta", async () => {
    const f = vi.fn(async () => {
      throw new Error("rede com T");
    });
    const c = criarClienteOficial(config, f as unknown as typeof fetch);
    await expect(c.enviarModelo("55", { nome: "a", idioma: "pt_BR" }, [])).rejects.toThrow("Não foi possível falar com a Meta.");
  });
});

describe("tempo limite", () => {
  it("toda chamada leva um signal de 30 s", async () => {
    const espiao = vi.spyOn(AbortSignal, "timeout");
    const f = vi.fn(async () => json({ messages: [{ id: "wamid.X" }] }));
    const c = criarClienteOficial(config, f as unknown as typeof fetch);
    await c.enviarModelo("55", { nome: "a", idioma: "pt_BR" }, []);
    const [, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(espiao).toHaveBeenCalledWith(30_000);
    espiao.mockRestore();
  });
  it("fetch que só termina quando abortado vira ErroMeta", async () => {
    const controle = new AbortController();
    const espiao = vi.spyOn(AbortSignal, "timeout").mockReturnValue(controle.signal);
    const f = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_, rejeitar) => init.signal!.addEventListener("abort", () => rejeitar(new DOMException("timeout", "TimeoutError")))),
    );
    const c = criarClienteOficial(config, f as unknown as typeof fetch);
    const p = c.estadoNumero();
    controle.abort();
    await expect(p).rejects.toThrow("Não foi possível falar com a Meta.");
    espiao.mockRestore();
  });
});

describe("editarModelo", () => {
  it("faz POST em /{metaId} só com categoria e componentes", async () => {
    const f = vi.fn(async () => json({ success: true }));
    const c = criarClienteOficial(config, f as unknown as typeof fetch);
    await c.editarModelo("META9", { name: "aviso", language: "pt_BR", category: "UTILITY", components: [{ type: "BODY", text: "Oi" }] });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${BASE_GRAPH}/META9`);
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ category: "UTILITY", components: [{ type: "BODY", text: "Oi" }] });
  });
  it("erro da Meta vira ErroMeta", async () => {
    const f = vi.fn(async () => json({ error: { code: 100, message: "x" } }, 400));
    const c = criarClienteOficial(config, f as unknown as typeof fetch);
    await expect(c.editarModelo("META9", { category: "UTILITY", components: [] })).rejects.toBeInstanceOf(ErroMeta);
  });
  it("mostra o motivo detalhado da Meta (error_user_msg) quando o código não tem tradução", async () => {
    const f = vi.fn(async () =>
      json({ error: { code: 131009, message: "(#131009) Parameter value is not valid", error_user_msg: "Exemplo inválido" } }, 400),
    );
    const c = criarClienteOficial(config, f as unknown as typeof fetch);
    await expect(c.criarModelo({})).rejects.toThrow("A Meta recusou: código 131009. (Exemplo inválido)");
  });
});

describe("listarModelos com código 100", () => {
  it("tenta de novo com menos parâmetros", async () => {
    const f = vi
      .fn()
      .mockResolvedValueOnce(json({ error: { code: 100, message: "Invalid parameter" } }, 400))
      .mockResolvedValueOnce(json({ error: { code: 100, message: "Invalid parameter" } }, 400))
      .mockResolvedValueOnce(json({ data: [{ id: "M1", name: "a", status: "APPROVED" }] }));
    const c = criarClienteOficial(config, f as unknown as typeof fetch);
    expect(await c.listarModelos()).toEqual([{ metaId: "M1", nome: "a", situacao: "APPROVED", motivo: null, categoria: null }]);
    expect(String(f.mock.calls[0][0])).toContain("category");
    expect(String(f.mock.calls[1][0])).toContain("category");
    expect(String(f.mock.calls[2][0])).toContain("fields=id,name,status");
    expect(String(f.mock.calls[2][0])).not.toContain("limit");
  });
  it("desiste depois da última tentativa e não repete outro código", async () => {
    const f = vi.fn(async () => json({ error: { code: 190, message: "x" } }, 400));
    const c = criarClienteOficial(config, f as unknown as typeof fetch);
    await expect(c.listarModelos()).rejects.toBeInstanceOf(ErroMeta);
    expect(f).toHaveBeenCalledTimes(1);
  });
});

describe("estadoNumero, criarModelo, inscreverApp", () => {
  it("lê o estado do número", async () => {
    const f = vi.fn(async () =>
      json({ verified_name: "IPE", display_phone_number: "+55 11", quality_rating: "GREEN", messaging_limit_tier: "TIER_1K" }),
    );
    const c = criarClienteOficial(config, f as unknown as typeof fetch);
    expect(await c.estadoNumero()).toEqual({ nome: "IPE", telefone: "+55 11", qualidade: "GREEN", limiteTier: "TIER_1K" });
    expect((f.mock.calls[0] as unknown as [string])[0]).toBe(
      `${BASE_GRAPH}/1400073463200537?fields=verified_name,display_phone_number,quality_rating,messaging_limit_tier`,
    );
  });
  it("cria modelo", async () => {
    const f = vi.fn(async () => json({ id: "m1", status: "PENDING" }));
    const c = criarClienteOficial(config, f as unknown as typeof fetch);
    expect(await c.criarModelo({ name: "x" })).toEqual({ metaId: "m1", situacao: "PENDING" });
    expect((f.mock.calls[0] as unknown as [string])[0]).toBe(`${BASE_GRAPH}/W1/message_templates`);
  });
  it("inscreve o app", async () => {
    const f = vi.fn(async () => json({ success: true }));
    const c = criarClienteOficial(config, f as unknown as typeof fetch);
    await c.inscreverApp();
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${BASE_GRAPH}/W1/subscribed_apps`);
    expect(init.method).toBe("POST");
  });
});

describe("listarModelos", () => {
  it("segue paging.next da Graph", async () => {
    const f = vi
      .fn()
      .mockResolvedValueOnce(
        json({ data: [{ id: "1", name: "a", status: "APPROVED", category: "MARKETING" }], paging: { next: `${BASE_GRAPH}/W1/message_templates?after=x` } }),
      )
      .mockResolvedValueOnce(json({ data: [{ id: "2", name: "b", status: "REJECTED", rejected_reason: "ABUSIVE" }] }));
    const c = criarClienteOficial(config, f as unknown as typeof fetch);
    expect(await c.listarModelos()).toEqual([
      { metaId: "1", nome: "a", situacao: "APPROVED", motivo: null, categoria: "marketing" },
      { metaId: "2", nome: "b", situacao: "REJECTED", motivo: "ABUSIVE", categoria: null },
    ]);
    expect((f.mock.calls[0] as unknown as [string])[0]).toBe(
      `${BASE_GRAPH}/W1/message_templates?fields=id,name,status,category,rejected_reason&limit=100`,
    );
  });
  it("rejeita paging.next de outra origem", async () => {
    const f = vi.fn(async () => json({ data: [], paging: { next: "https://evil.example/x" } }));
    const c = criarClienteOficial(config, f as unknown as typeof fetch);
    await expect(c.listarModelos()).rejects.toBeInstanceOf(ErroMeta);
    expect(f).toHaveBeenCalledTimes(1);
  });
});

describe("subirExemplo", () => {
  it("faz 3 chamadas na ordem e devolve o h", async () => {
    const f = vi
      .fn()
      .mockResolvedValueOnce(json({ id: "APP1" }))
      .mockResolvedValueOnce(json({ id: "upload:abc" }))
      .mockResolvedValueOnce(json({ h: "HANDLE" }));
    const c = criarClienteOficial(config, f as unknown as typeof fetch);
    const bytes = new Uint8Array([1, 2, 3]);
    expect(await c.subirExemplo(bytes, "video/mp4")).toBe("HANDLE");
    const calls = f.mock.calls as unknown as [string, RequestInit][];
    expect(calls[0][0]).toBe(`${BASE_GRAPH}/app`);
    expect(calls[1][0]).toBe(`${BASE_GRAPH}/APP1/uploads?file_name=exemplo.mp4&file_length=3&file_type=video%2Fmp4`);
    expect(calls[1][1].method).toBe("POST");
    expect(calls[2][0]).toBe(`${BASE_GRAPH}/upload:abc`);
    const h = calls[2][1].headers as Record<string, string>;
    expect(h.Authorization).toBe("OAuth T");
    expect(h.file_offset).toBe("0");
    expect(calls[2][1].body).toBe(bytes);
  });
});

describe("subirExemplo com sessão fora da Graph", () => {
  it("rejeita e não chama a terceira vez", async () => {
    const f = vi
      .fn()
      .mockResolvedValueOnce(json({ id: "APP1" }))
      .mockResolvedValueOnce(json({ id: "https://evil.example/x" }));
    const c = criarClienteOficial(config, f as unknown as typeof fetch);
    await expect(c.subirExemplo(new Uint8Array([1]), "image/png")).rejects.toThrow("A Meta respondeu com um endereço inesperado.");
    expect(f).toHaveBeenCalledTimes(2);
  });
});

describe("traduzirErroOficial", () => {
  it("traduz códigos conhecidos e o resto", () => {
    expect(traduzirErroOficial(190, "")).toBe("O token da Meta venceu ou foi revogado.");
    expect(traduzirErroOficial(10, "")).toBe("O token não tem permissão para o WhatsApp.");
    expect(traduzirErroOficial(200, "")).toBe("O token não tem permissão para o WhatsApp.");
    expect(traduzirErroOficial(131047, "")).toBe("Passou a janela de 24 h: só modelo aprovado.");
    expect(traduzirErroOficial(132001, "")).toBe("O modelo não existe ou não está aprovado.");
    expect(traduzirErroOficial(133010, "")).toBe("O número oficial ainda não foi registrado na Meta.");
    expect(traduzirErroOficial(131056, "")).toBe("Muitos envios seguidos; tente mais tarde.");
    expect(traduzirErroOficial(80007, "")).toBe("Muitos envios seguidos; tente mais tarde.");
    expect(traduzirErroOficial(999, "")).toBe("A Meta recusou: código 999.");
    expect(traduzirErroOficial(100, "Unsupported get request.")).toBe("A Meta recusou: código 100. (Unsupported get request.)");
    expect(traduzirErroOficial(100, "bad EAAG1234567890abcdefghijKLMN token")).toBe("A Meta recusou: código 100. (bad [token] token)");
  });
});

describe("corpoModeloMeta", () => {
  const base = {
    nome: "aviso",
    categoria: "utilidade",
    cabecalho: "video",
    cabecalhoTexto: null,
    corpo: "Olá {{1}}",
    exemplos: ["Ana"],
    rodape: null,
    botoes: [{ tipo: "url", texto: "Abrir", url: "https://x.com" }],
    midia: { handleExemplo: "H1" },
  };
  it("monta vídeo, corpo e botão url", () => {
    const r = corpoModeloMeta(base as never) as { name: string; language: string; category: string; components: Record<string, unknown>[] };
    expect(r.name).toBe("aviso");
    expect(r.language).toBe("pt_BR");
    expect(r.category).toBe("UTILITY");
    expect(r.components).toEqual([
      { type: "HEADER", format: "VIDEO", example: { header_handle: ["H1"] } },
      { type: "BODY", text: "Olá {{1}}", example: { body_text: [["Ana"]] } },
      { type: "BUTTONS", buttons: [{ type: "URL", text: "Abrir", url: "https://x.com" }] },
    ]);
  });
  it("texto, rodapé, marketing e resposta rápida", () => {
    const r = corpoModeloMeta({
      ...base,
      categoria: "marketing",
      cabecalho: "texto",
      cabecalhoTexto: "Oi",
      corpo: "Sem variável",
      exemplos: ["Ana"],
      rodape: "Rod",
      botoes: [{ tipo: "resposta", texto: "Não quero receber" }],
      midia: null,
    } as never) as { category: string; components: unknown[] };
    expect(r.category).toBe("MARKETING");
    expect(r.components).toEqual([
      { type: "HEADER", format: "TEXT", text: "Oi" },
      { type: "BODY", text: "Sem variável" },
      { type: "FOOTER", text: "Rod" },
      { type: "BUTTONS", buttons: [{ type: "QUICK_REPLY", text: "Não quero receber" }] },
    ]);
  });
});
