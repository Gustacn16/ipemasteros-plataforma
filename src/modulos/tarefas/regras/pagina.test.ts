import { describe, expect, it } from "vitest";
import { conteudoParaEnvio, descendentes, linkPermitido, montarArvore, validarConteudoPagina } from "./pagina";

const docValido = {
  type: "doc",
  content: [
    { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "TO DO" }] },
    {
      type: "taskList",
      content: [{ type: "taskItem", attrs: { checked: true }, content: [{ type: "paragraph", content: [{ type: "text", text: "Agenda" }] }] }],
    },
    {
      type: "table",
      content: [{ type: "tableRow", content: [{ type: "tableHeader", content: [{ type: "paragraph" }] }] }],
    },
    {
      type: "paragraph",
      content: [{ type: "text", text: "site", marks: [{ type: "link", attrs: { href: "https://ipemaster.com.br" } }, { type: "bold" }] }],
    },
  ],
};

describe("validarConteudoPagina", () => {
  it("aceita títulos, checklist, tabela e link http", () => {
    expect(validarConteudoPagina(docValido)).toBeNull();
  });

  it("recusa nó que o editor não tem", () => {
    expect(validarConteudoPagina({ type: "doc", content: [{ type: "image", attrs: { src: "x" } }] })).not.toBeNull();
  });

  it("recusa link javascript:", () => {
    const doc = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "x", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] }] }],
    };
    expect(validarConteudoPagina(doc)).not.toBeNull();
  });

  it("recusa raiz que não é doc", () => {
    expect(validarConteudoPagina({ type: "paragraph" })).not.toBeNull();
    expect(validarConteudoPagina("texto")).not.toBeNull();
  });

  it("recusa página acima de 1 MB com mensagem própria", () => {
    const doc = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "x".repeat(1_100_000) }] }] };
    expect(validarConteudoPagina(doc)).toBe("Página grande demais, divida em subpáginas.");
  });

  it("mede o tamanho em bytes (acentos contam mais)", () => {
    const doc = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "ç".repeat(500_000) }] }] };
    expect(validarConteudoPagina(doc)).toBe("Página grande demais, divida em subpáginas.");
  });

  it("recusa aninhamento profundo demais", () => {
    let no: Record<string, unknown> = { type: "paragraph" };
    for (let i = 0; i < 70; i++) no = { type: "bulletList", content: [{ type: "listItem", content: [no] }] };
    expect(validarConteudoPagina({ type: "doc", content: [no] })).toBe("A página tem níveis demais. Diminua o recuo das listas.");
  });
});

describe("linkPermitido", () => {
  it("aceita só http, https e mailto absolutos", () => {
    expect(linkPermitido("https://a.com")).toBe(true);
    expect(linkPermitido("mailto:x@y.com")).toBe(true);
    expect(linkPermitido("tel:123")).toBe(false);
    expect(linkPermitido("/relativo")).toBe(false);
    expect(linkPermitido("javascript:alert(1)")).toBe(false);
  });
});

describe("montarArvore com ciclo", () => {
  it("põe na raiz as páginas presas num ciclo", () => {
    const arvore = montarArvore([
      { id: "a", paiId: "b" },
      { id: "b", paiId: "a" },
      { id: "c", paiId: null },
      { id: "d", paiId: "a" },
    ]);
    expect(arvore.map((n) => n.id).sort()).toEqual(["a", "b", "c"]);
    expect(arvore.find((n) => n.id === "a")!.filhas.map((n) => n.id)).toEqual(["d"]);
  });
});

describe("árvore de páginas", () => {
  const paginas = [
    { id: "A", paiId: null },
    { id: "B", paiId: "A" },
    { id: "C", paiId: "B" },
    { id: "D", paiId: null },
  ];

  it("descendentes inclui netos e não inclui a raiz", () => {
    expect(descendentes(paginas, "A").sort()).toEqual(["B", "C"]);
    expect(descendentes(paginas, "D")).toEqual([]);
  });

  it("montarArvore aninha por paiId mantendo a ordem", () => {
    const arvore = montarArvore(paginas);
    expect(arvore.map((p) => p.id)).toEqual(["A", "D"]);
    expect(arvore[0]!.filhas[0]!.filhas[0]!.id).toBe("C");
  });

  it("página cujo pai sumiu vai para a raiz", () => {
    expect(montarArvore([{ id: "X", paiId: "excluida" }]).map((p) => p.id)).toEqual(["X"]);
  });
});

describe("conteudoParaEnvio", () => {
  // O ProseMirror cria os attrs (título, checklist, tabela) sem protótipo; o React manda
  // esses objetos ao servidor como "referência temporária" e o Prisma quebra ao gravar.
  it("devolve só objetos comuns, mesmo com attrs sem protótipo", () => {
    const attrs = Object.assign(Object.create(null), { checked: false });
    const doc = { type: "doc", content: [{ type: "taskList", content: [{ type: "taskItem", attrs, content: [] }] }] };
    const enviado = conteudoParaEnvio(doc) as { content: { content: { attrs: object }[] }[] };
    expect(Object.getPrototypeOf(enviado.content[0].content[0].attrs)).toBe(Object.prototype);
    expect(enviado).toEqual({ type: "doc", content: [{ type: "taskList", content: [{ type: "taskItem", attrs: { checked: false }, content: [] }] }] });
  });
});
