import { describe, expect, it } from "vitest";
import { escolherPaginasDePos, normalizarUrl, urlDoSite } from "./descoberta";

describe("urlDoSite", () => {
  it("domínio vira a página inicial em https", () => {
    expect(urlDoSite("concorrente.com.br")).toBe("https://concorrente.com.br/");
    expect(urlDoSite("https://www.concorrente.com.br/pos")).toBe("https://www.concorrente.com.br/");
  });
  it("lixo vira null", () => {
    expect(urlDoSite("")).toBeNull();
    expect(urlDoSite("não é site")).toBeNull();
  });
});

describe("normalizarUrl", () => {
  it("ignora www, barra final, query e âncora", () => {
    expect(normalizarUrl("https://www.x.com.br/pos/?utm=1#topo")).toBe("x.com.br/pos");
    expect(normalizarUrl("http://x.com.br/")).toBe("x.com.br");
  });
});

describe("escolherPaginasDePos", () => {
  const base = "https://www.x.com.br/";
  const links = [
    { url: "/pos-graduacao/dermatologia", texto: "Pós em Dermatologia" },
    { url: "https://x.com.br/especializacao-em-cardiologia?utm_source=menu", texto: "Cardiologia" },
    { url: "/cursos", texto: "Nossos cursos" },
    { url: "/blog/curso-de-verao", texto: "Blog: curso de verão" },
    { url: "/politica-de-privacidade", texto: "Privacidade" },
    { url: "https://outro.com.br/pos-graduacao", texto: "Pós de outro site" },
    { url: "mailto:pos@x.com.br", texto: "pós por e-mail" },
    { url: "/arquivos/pos-graduacao.pdf", texto: "Edital da pós" },
    { url: "/pos-graduacao/dermatologia#inscricao", texto: "Inscreva-se" },
    { url: "/contato", texto: "Fale conosco" },
  ];

  it("pega só links do mesmo site que parecem de pós, sem repetir, os mais claros primeiro", () => {
    expect(escolherPaginasDePos(links, base, new Set(), 10)).toEqual([
      { url: "https://www.x.com.br/pos-graduacao/dermatologia", rotulo: "Pós em Dermatologia" },
      { url: "https://x.com.br/especializacao-em-cardiologia", rotulo: "Cardiologia" },
      { url: "https://www.x.com.br/cursos", rotulo: "Nossos cursos" },
    ]);
  });

  it("respeita as vagas e o que já é conhecido (inclusive página excluída)", () => {
    const conhecidas = new Set([normalizarUrl("https://x.com.br/pos-graduacao/dermatologia")]);
    expect(escolherPaginasDePos(links, base, conhecidas, 1)).toEqual([{ url: "https://x.com.br/especializacao-em-cardiologia", rotulo: "Cardiologia" }]);
    expect(escolherPaginasDePos(links, base, new Set(), 0)).toEqual([]);
  });

  it("sem texto no link, o rótulo vem do endereço e cabe em 60 caracteres", () => {
    const r = escolherPaginasDePos([{ url: "/pos-graduacao-em-medicina-de-familia-e-comunidade-com-enfase-em-urgencia", texto: "  " }], base, new Set(), 5);
    expect(r[0].rotulo.length).toBeLessThanOrEqual(60);
    expect(r[0].rotulo.startsWith("pos graduacao em medicina")).toBe(true);
  });
});
