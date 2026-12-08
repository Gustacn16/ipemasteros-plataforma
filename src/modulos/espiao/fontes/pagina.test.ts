import { describe, expect, it } from "vitest";
import { ErroNegocio } from "@/lib/erros";
import { baixarPagina, ipPrivado, lerLinks, lerPagina } from "./pagina";

const publico = async () => ["93.184.216.34"];
const html = (corpo: string, status = 200, headers: Record<string, string> = {}) =>
  new Response(corpo, { status, headers: { "content-type": "text/html", ...headers } });

function fetchFalso(respostas: Record<string, () => Response>) {
  const pedidos: string[] = [];
  const fn = (async (entrada: string | URL | Request, init?: RequestInit) => {
    const url = String(entrada);
    pedidos.push(url);
    expect(init?.redirect).toBe("manual");
    const r = respostas[url];
    if (!r) throw new Error(`URL inesperada: ${url}`);
    return r();
  }) as typeof fetch;
  return { fn, pedidos };
}

describe("ipPrivado", () => {
  it("reconhece redes internas, locais e IPv4 mapeado", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.0.1", "169.254.169.254", "0.0.0.0", "100.64.0.1", "::1", "fc00::1", "fd12::1", "fe80::1", "::ffff:10.0.0.1"])
      expect(ipPrivado(ip), ip).toBe(true);
    for (const ip of ["93.184.216.34", "172.32.0.1", "8.8.8.8", "2606:4700::1111"]) expect(ipPrivado(ip), ip).toBe(false);
  });

  it("reconhece IPv4 dentro de IPv6 na forma hexadecimal (como o URL normaliza) e faixas reservadas", () => {
    for (const ip of ["::ffff:7f00:1", "::ffff:a9fe:a9fe", "::7f00:1", "::ffff:0a00:0001", "64:ff9b::a00:1", "2002:7f00:1::", "ff02::1", "192.0.0.8", "198.18.0.1", "224.0.0.1", "255.255.255.255"])
      expect(ipPrivado(ip), ip).toBe(true);
    expect(ipPrivado("::ffff:5db8:d822"), "mapeado público").toBe(false);
  });

  it("recusa as formas que o URL reescreve em hexadecimal", async () => {
    const { fn, pedidos } = fetchFalso({});
    for (const url of ["http://[::ffff:127.0.0.1]/", "http://[::ffff:169.254.169.254]/", "http://[::127.0.0.1]/"]) {
      await expect(baixarPagina(url, { fetchFn: fn, resolver: async (h) => [h] }), url).rejects.toThrow("Endereço não permitido");
    }
    expect(pedidos).toHaveLength(0);
  });
});

describe("baixarPagina", () => {
  it("recusa IP interno direto e protocolo que não é http", async () => {
    const { fn, pedidos } = fetchFalso({});
    for (const url of ["http://127.0.0.1/", "http://10.0.0.5/", "http://169.254.169.254/latest", "ftp://x.com/"]) {
      await expect(baixarPagina(url, { fetchFn: fn, resolver: async (h) => [h] }), url).rejects.toThrow("Endereço não permitido");
    }
    expect(pedidos).toHaveLength(0);
  });

  it("recusa domínio que resolve para rede interna", async () => {
    const { fn } = fetchFalso({});
    await expect(baixarPagina("https://interno.exemplo.com/", { fetchFn: fn, resolver: async () => ["10.1.2.3"] })).rejects.toThrow("Endereço não permitido");
  });

  it("recusa redirecionamento para rede interna", async () => {
    const { fn } = fetchFalso({ "https://a.com/": () => html("", 302, { location: "http://192.168.0.1/" }) });
    const resolver = async (h: string) => (h === "a.com" ? ["93.184.216.34"] : [h]);
    await expect(baixarPagina("https://a.com/", { fetchFn: fn, resolver })).rejects.toThrow("Endereço não permitido");
  });

  it("segue até 3 redirecionamentos e para no 4º", async () => {
    const r = (de: string, para: string) => [de, () => html("", 301, { location: para })] as const;
    const tres = fetchFalso(Object.fromEntries([r("https://a.com/0", "/1"), r("https://a.com/1", "/2"), r("https://a.com/2", "/3"), ["https://a.com/3", () => html("<body>ok</body>")]]));
    await expect(baixarPagina("https://a.com/0", { fetchFn: tres.fn, resolver: publico })).resolves.toMatchObject({ urlFinal: "https://a.com/3" });
    const quatro = fetchFalso(Object.fromEntries([r("https://a.com/0", "/1"), r("https://a.com/1", "/2"), r("https://a.com/2", "/3"), r("https://a.com/3", "/4")]));
    await expect(baixarPagina("https://a.com/0", { fetchFn: quatro.fn, resolver: publico })).rejects.toThrow("Não foi possível abrir a página");
  });

  it("corpo acima de 2 MB lança", async () => {
    const { fn } = fetchFalso({ "https://a.com/": () => html("x".repeat(2 * 1024 * 1024 + 1)) });
    const erro = await baixarPagina("https://a.com/", { fetchFn: fn, resolver: publico }).catch((e) => e);
    expect(erro).toBeInstanceOf(ErroNegocio);
    expect(erro.message).toBe("Página grande demais");
  });
});

describe("lerPagina", () => {
  it("página curta não é legível", async () => {
    const { fn } = fetchFalso({ "https://a.com/": () => html(`<body>${"a".repeat(200)}</body>`) });
    await expect(lerPagina("https://a.com/", { fetchFn: fn, resolver: publico })).resolves.toMatchObject({ legivel: false });
  });

  it("página de venda é legível e traz os preços", async () => {
    const corpo = `<body><h1>Pós em Dermatologia</h1><p>${"Conteúdo completo do curso. ".repeat(15)}</p><p>12x de R$ 899 ou R$ 9.990,00</p></body>`;
    const { fn } = fetchFalso({ "https://a.com/": () => html(corpo) });
    const r = await lerPagina("https://a.com/", { fetchFn: fn, resolver: publico });
    expect(r.legivel).toBe(true);
    expect(r.precos).toEqual(["12x R$ 899,00", "R$ 9.990,00"]);
  });
});

describe("lerLinks", () => {
  it("devolve os links da página com o texto de cada um, a partir do endereço final", async () => {
    const corpo = `<body><nav><a href="/pos/derma">Pós em <b>Derma</b></a><a href="https://a.com/cursos">Cursos</a><a>sem href</a></nav></body>`;
    const { fn } = fetchFalso({ "https://a.com/": () => html("", 301, { location: "https://www.a.com/" }), "https://www.a.com/": () => html(corpo) });
    const r = await lerLinks("https://a.com/", { fetchFn: fn, resolver: publico });
    expect(r.urlFinal).toBe("https://www.a.com/");
    expect(r.links).toEqual([
      { url: "/pos/derma", texto: "Pós em Derma" },
      { url: "https://a.com/cursos", texto: "Cursos" },
    ]);
  });
});

describe("cabeçalhos e bloqueio", () => {
  it("se apresenta como navegador comum e em português", async () => {
    let cabecalhos: Headers | undefined;
    const fn = (async (_: string | URL | Request, init?: RequestInit) => {
      cabecalhos = new Headers(init?.headers);
      return html("<body>ok</body>");
    }) as typeof fetch;
    await baixarPagina("https://a.com/", { fetchFn: fn, resolver: publico });
    expect(cabecalhos?.get("user-agent")).toMatch(/Chrome\/\d+/);
    expect(cabecalhos?.get("user-agent")).not.toMatch(/leitor|bot/i);
    expect(cabecalhos?.get("accept-language")).toContain("pt-BR");
  });

  it("403 ou 429 viram 'o site bloqueou a leitura'", async () => {
    for (const status of [401, 403, 429]) {
      const { fn } = fetchFalso({ "https://a.com/": () => html("bloqueado", status) });
      await expect(baixarPagina("https://a.com/", { fetchFn: fn, resolver: publico })).rejects.toThrow("O site bloqueou a leitura");
    }
  });
});
