import { describe, expect, it } from "vitest";
import { esquemaEspaco, esquemaStatusLista } from "./estrutura";
import { esquemaSalvarPagina } from "./pagina";
import { esquemaAtualizarTarefa, esquemaNovaTarefa } from "./tarefa";

describe("esquemas de estrutura", () => {
  it("recusa espaço sem nome", () => {
    expect(esquemaEspaco.safeParse({ nome: "   ", cor: "#ff0000" }).success).toBe(false);
  });

  it("recusa cor fora de #RRGGBB e normaliza para minúsculas", () => {
    expect(esquemaEspaco.safeParse({ nome: "Marketing", cor: "red" }).success).toBe(false);
    expect(esquemaEspaco.parse({ nome: "Marketing", cor: "#FF8800" }).cor).toBe("#ff8800");
  });

  it("recusa tipo de status desconhecido", () => {
    const r = esquemaStatusLista.safeParse({
      listaId: "l1",
      status: [
        { nome: "A fazer", cor: "#aaaaaa", tipo: "aberto" },
        { nome: "Feito", cor: "#22c55e", tipo: "pronto" },
      ],
    });
    expect(r.success).toBe(false);
  });
});

describe("esquemas de tarefa", () => {
  const base = {
    tarefaId: "t1",
    titulo: "Subir campanha de Black Friday paciente modelo",
    descricao: "",
    prioridade: "normal",
    dataInicio: "",
    dataEntrega: "2026-11-27",
    responsaveis: ["u1"],
  };

  it("recusa título só com espaços", () => {
    expect(esquemaNovaTarefa.safeParse({ listaId: "l1", titulo: "   " }).success).toBe(false);
  });

  it("aceita subtarefas na criação, descartando linhas vazias", () => {
    const r = esquemaNovaTarefa.parse({ listaId: "l1", titulo: "Lançamento", subtarefas: [" Arte ", "", "  ", "Texto"] });
    expect(r.subtarefas).toEqual(["Arte", "Texto"]);
    expect(esquemaNovaTarefa.parse({ listaId: "l1", titulo: "Sem subtarefas" }).subtarefas).toEqual([]);
  });

  it("recusa subtarefas dentro de uma subtarefa", () => {
    const r = esquemaNovaTarefa.safeParse({ listaId: "l1", titulo: "Sub", tarefaPaiId: "t1", subtarefas: ["Neta"] });
    expect(r.success).toBe(false);
  });

  it("recusa mais de 50 subtarefas e título de subtarefa longo demais", () => {
    expect(esquemaNovaTarefa.safeParse({ listaId: "l1", titulo: "T", subtarefas: Array(51).fill("x") }).success).toBe(false);
    expect(esquemaNovaTarefa.safeParse({ listaId: "l1", titulo: "T", subtarefas: ["x".repeat(201)] }).success).toBe(false);
  });

  it("converte datas do formulário e vazio em null", () => {
    const r = esquemaAtualizarTarefa.parse(base);
    expect(r.dataEntrega?.toISOString()).toBe("2026-11-27T00:00:00.000Z");
    expect(r.dataInicio).toBeNull();
    expect(r.descricao).toBeNull();
  });

  it("recusa início depois da entrega, apontando o campo de início", () => {
    const r = esquemaAtualizarTarefa.safeParse({ ...base, dataInicio: "2026-11-28" });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path).toEqual(["dataInicio"]);
  });
});

describe("esquema da página", () => {
  const base = { paginaId: "p1", versao: 1, conteudo: { type: "doc" } };

  it("título vazio vira Sem título", () => {
    expect(esquemaSalvarPagina.parse({ ...base, titulo: "   " }).titulo).toBe("Sem título");
  });

  it("recusa título com mais de 120 caracteres", () => {
    expect(esquemaSalvarPagina.safeParse({ ...base, titulo: "x".repeat(121) }).success).toBe(false);
  });
});
