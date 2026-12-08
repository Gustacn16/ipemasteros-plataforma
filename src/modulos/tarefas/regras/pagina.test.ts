import { describe, expect, it } from "vitest";
import { descendentes, montarArvore, validarConteudoPagina } from "./pagina";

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
