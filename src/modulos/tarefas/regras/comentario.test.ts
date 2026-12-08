import { describe, expect, it } from "vitest";
import { consultaMencao, mencoesValidas, partesComentario } from "./comentario";

describe("partesComentario", () => {
  it("separa link, tempo e menção do texto comum", () => {
    const partes = partesComentario("@Ana Souza veja 01:23 em https://drive.google.com/x?a=1.", ["Ana Souza"]);
    expect(partes).toEqual([
      { tipo: "mencao", valor: "@Ana Souza" },
      { tipo: "texto", valor: " veja " },
      { tipo: "tempo", valor: "01:23" },
      { tipo: "texto", valor: " em " },
      { tipo: "link", valor: "https://drive.google.com/x?a=1" },
      { tipo: "texto", valor: "." },
    ]);
  });

  it("aceita h:mm:ss e não destaca números soltos nem horas inválidas", () => {
    expect(partesComentario("1:02:03 e 12 e 5:7", []).filter((p) => p.tipo === "tempo").map((p) => p.valor)).toEqual(["1:02:03"]);
  });

  it("só destaca @ de quem foi mencionado", () => {
    expect(partesComentario("@Bia oi", ["Ana"])).toEqual([{ tipo: "texto", valor: "@Bia oi" }]);
  });

  it("link longo cheio de pontos não trava (5000 caracteres)", () => {
    const texto = `http://a${".".repeat(4990)}x`;
    const inicio = performance.now();
    partesComentario(texto, []);
    expect(performance.now() - inicio).toBeLessThan(50);
  });

  it("não transforma javascript: em link", () => {
    expect(partesComentario("javascript:alert(1)", []).every((p) => p.tipo !== "link")).toBe(true);
  });
});

describe("mencoesValidas", () => {
  const pessoas = [
    { id: "u1", nome: "Ana" },
    { id: "u2", nome: "Bruno Lima" },
    { id: "u3", nome: "Carla" },
  ];

  it("mantém só quem pode ser marcado, aparece no texto e não é o autor", () => {
    expect(mencoesValidas("@Ana e @Bruno Lima, @Carla", ["u1", "u2", "u3", "x"], pessoas, "u3")).toEqual(["u1", "u2"]);
  });

  it("ignora id mandado sem o @Nome no texto e repetidos", () => {
    expect(mencoesValidas("oi @Ana", ["u1", "u1", "u2"], pessoas, "u9")).toEqual(["u1"]);
  });
});

describe("consultaMencao", () => {
  it("devolve o trecho digitado depois do @ até o cursor", () => {
    expect(consultaMencao("oi @an", 6)).toEqual({ inicio: 3, termo: "an" });
    expect(consultaMencao("@", 1)).toEqual({ inicio: 0, termo: "" });
  });

  it("não abre no meio de e-mail nem depois de espaço duplo", () => {
    expect(consultaMencao("a@b", 3)).toBeNull();
    expect(consultaMencao("oi @ana  x", 10)).toBeNull();
  });
});
