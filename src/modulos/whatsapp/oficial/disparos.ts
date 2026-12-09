import "server-only";
import { z } from "zod";
import type { CategoriaModeloOficial, SituacaoDisparoOficial, SituacaoEnvioOficial } from "@/generated/prisma/client";
import { registrarAuditoria } from "@/lib/auditoria";
import { ErroNegocio } from "@/lib/erros";
import { ErroPermissao, temPermissao } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import type { UsuarioAtual } from "@/lib/sessao";
import { diaEmSaoPaulo } from "@/modulos/tarefas/regras/prazo";
import { horarioLocalSaoPaulo } from "../esquemas/aviso";
import { sincronizarContatos } from "./contatos";
import { custoEstimado, MAX_NUMEROS_DIGITADOS, telefoneOficial, variaveisDoTexto, type CampoVariavel } from "./regras";

const ESCOPO = "whatsapp:oficial";
const MSG_MUDOU = "Este disparo já mudou. Atualize a página.";
const NOME_TESTE = "Contato de teste";
const TOLERANCIA_AGENDA_MS = 60_000; // o seletor de horário vai até o minuto

export const PRECO_UTILIDADE_PADRAO = 6800;
export const PRECO_MARKETING_PADRAO = 62500;
export const LIMITE_OFICIAL_PADRAO = 50_000_000;

export type Publico =
  | { tipo: "turma"; turmaId: string }
  | { tipo: "produto"; produtoId: string }
  | { tipo: "digitados"; telefones: string[] };

export type PessoaDoPublico = { contatoId: string; nome: string; turma: string | null; dataFormatura: Date | null };
export type ForaDoPublico = { descadastrados: number; invalidos: number; repetidos: number; semConsentimento: number };
export type VariavelDisparo = { campo: CampoVariavel } | { fixo: string };
export type VariaveisDisparo = Record<string, VariavelDisparo>;

function exigir(ator: UsuarioAtual) {
  if (!temPermissao(ator.papel, ESCOPO)) throw new ErroPermissao(ESCOPO);
}

// ---------- público ----------

type Candidata = { telefone: string | null; nome: string; turma: string | null; dataFormatura: Date | null };

async function candidatasDoPublico(publico: Publico): Promise<Candidata[]> {
  if (publico.tipo === "turma") {
    const matriculas = await prisma.matricula.findMany({
      where: { turmaId: publico.turmaId, situacao: "ativa" },
      select: { dataFormatura: true, turma: { select: { nome: true } }, aluno: { select: { nome: true, telefone: true } } },
    });
    return matriculas.map((m) => ({
      telefone: telefoneOficial(m.aluno.telefone),
      nome: m.aluno.nome,
      turma: m.turma.nome,
      dataFormatura: m.dataFormatura,
    }));
  }
  if (publico.tipo === "produto") {
    const vendas = await prisma.venda.findMany({
      where: { produtoId: publico.produtoId, excluidoEm: null },
      select: { id: true, nomeCliente: true, whatsappCliente: true },
    });
    const matriculas = await prisma.matricula.findMany({
      where: { vendaId: { in: vendas.map((v) => v.id) } },
      select: { vendaId: true, dataFormatura: true, turma: { select: { nome: true } } },
    });
    const porVenda = new Map(matriculas.map((m) => [m.vendaId, m]));
    return vendas.map((v) => {
      const m = porVenda.get(v.id);
      return { telefone: telefoneOficial(v.whatsappCliente), nome: v.nomeCliente, turma: m?.turma.nome ?? null, dataFormatura: m?.dataFormatura ?? null };
    });
  }
  if (publico.telefones.length > MAX_NUMEROS_DIGITADOS) {
    throw new ErroNegocio(`Digite no máximo ${MAX_NUMEROS_DIGITADOS} números.`);
  }
  return publico.telefones.map((t) => ({ telefone: telefoneOficial(t.replace(/\D/g, "")), nome: NOME_TESTE, turma: null, dataFormatura: null }));
}

/** Quem recebe o disparo e quantos ficaram de fora (e por quê). Sincroniza os contatos antes. */
export async function resolverPublico(
  publico: Publico,
  categoria: CategoriaModeloOficial,
): Promise<{ pessoas: PessoaDoPublico[]; fora: ForaDoPublico }> {
  const candidatas = await candidatasDoPublico(publico);
  if (publico.tipo === "digitados") {
    const telefones = [...new Set(candidatas.flatMap((c) => (c.telefone ? [c.telefone] : [])))];
    const existentes = await prisma.contatoOficial.findMany({ where: { telefone: { in: telefones } }, select: { telefone: true } });
    const tem = new Set(existentes.map((c) => c.telefone));
    const faltam = telefones.filter((t) => !tem.has(t));
    if (faltam.length > 0) {
      await prisma.contatoOficial.createMany({
        data: faltam.map((telefone) => ({ telefone, nome: NOME_TESTE, origem: "manual" as const })),
        skipDuplicates: true,
      });
    }
  } else {
    await sincronizarContatos();
  }

  const telefones = [...new Set(candidatas.flatMap((c) => (c.telefone ? [c.telefone] : [])))];
  const contatos = await prisma.contatoOficial.findMany({ where: { telefone: { in: telefones } } });
  const porTelefone = new Map(contatos.map((c) => [c.telefone, c]));

  const fora: ForaDoPublico = { descadastrados: 0, invalidos: 0, repetidos: 0, semConsentimento: 0 };
  const pessoas: PessoaDoPublico[] = [];
  const vistos = new Set<string>();
  for (const c of candidatas) {
    const contato = c.telefone ? porTelefone.get(c.telefone) : undefined;
    if (!contato) {
      fora.invalidos++;
    } else if (vistos.has(contato.id)) {
      fora.repetidos++;
    } else {
      vistos.add(contato.id);
      if (contato.descadastradoEm) fora.descadastrados++;
      else if (categoria === "marketing" && !contato.consentimentoMarketing) fora.semConsentimento++;
      else pessoas.push({ contatoId: contato.id, nome: c.nome, turma: c.turma, dataFormatura: c.dataFormatura });
    }
  }
  return { pessoas, fora };
}

/** Valores, em ordem, de cada {{n}} do corpo para esta pessoa. */
export function valoresDasVariaveis(variaveis: VariaveisDisparo, pessoa: PessoaDoPublico): string[] {
  return Object.keys(variaveis)
    .sort((a, b) => Number(a) - Number(b))
    .map((n) => {
      const v = variaveis[n]!;
      if ("fixo" in v) return v.fixo;
      switch (v.campo) {
        case "nome":
          return pessoa.nome;
        case "primeiro_nome":
          return pessoa.nome.trim().split(/\s+/)[0] ?? "";
        case "turma":
          return pessoa.turma ?? "sua turma";
        case "data_formatura": {
          if (!pessoa.dataFormatura) return "a definir";
          const [a, m, d] = pessoa.dataFormatura.toISOString().slice(0, 10).split("-");
          return `${d}/${m}/${a}`;
        }
      }
    });
}

// ---------- dinheiro ----------

/** Preços por categoria e limite do mês da API oficial, da linha "unica" (ou os padrões). */
export async function precosELimite() {
  const linha = await prisma.configuracaoWhatsapp.findUnique({ where: { id: "unica" } });
  return {
    precos: {
      utilidade: linha?.precoUtilidadeMicroUsd ?? PRECO_UTILIDADE_PADRAO,
      marketing: linha?.precoMarketingMicroUsd ?? PRECO_MARKETING_PADRAO,
    },
    limite: linha?.limiteOficialMicroUsd ?? LIMITE_OFICIAL_PADRAO,
  };
}

/** Soma do custo dos envios aceitos pela Meta no mês de São Paulo de `agora`. */
export async function gastoDoMes(agora: Date): Promise<number> {
  const [ano, mes] = diaEmSaoPaulo(agora).split("-").map(Number) as [number, number];
  const de = new Date(Date.UTC(ano, mes - 1, 1, 3));
  const ate = new Date(Date.UTC(ano, mes, 1, 3));
  const r = await prisma.envioOficial.aggregate({ _sum: { custoMicroUsd: true }, where: { enviadoEm: { gte: de, lt: ate } } });
  return r._sum.custoMicroUsd ?? 0;
}

/**
 * Custo ainda não gasto de envios que já estão na fila (pendente ou enviando) de disparos aprovados ou em envio,
 * ao preço atual de cada categoria. O limite do mês precisa reservar isso.
 */
export async function comprometidoMicroUsd(): Promise<number> {
  const { precos } = await precosELimite();
  const onde = (categoria: CategoriaModeloOficial) => ({
    situacao: { in: ["pendente", "enviando"] as SituacaoEnvioOficial[] },
    disparo: { situacao: { in: ["aprovado", "enviando"] as SituacaoDisparoOficial[] }, modelo: { categoria } },
  });
  const [utilidade, marketing] = await Promise.all([
    prisma.envioOficial.count({ where: onde("utilidade") }),
    prisma.envioOficial.count({ where: onde("marketing") }),
  ]);
  return utilidade * precos.utilidade + marketing * precos.marketing;
}

async function exigirSaldo(custo: number, agora: Date): Promise<void> {
  const { limite } = await precosELimite();
  const total = custo + (await gastoDoMes(agora)) + (await comprometidoMicroUsd());
  if (total > limite) {
    throw new ErroNegocio(`O custo estimado passa do limite do mês (US$ ${dolares(total)} de US$ ${dolares(limite)}).`);
  }
}

function dolares(microUsd: number): string {
  return (microUsd / 1_000_000).toFixed(2).replace(".", ",");
}

async function modeloDoDisparo(modeloId: string) {
  const modelo = await prisma.modeloOficial.findUnique({ where: { id: modeloId } });
  if (!modelo) throw new ErroNegocio("Modelo não encontrado.");
  return modelo;
}

const esquemaPublico = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("turma"), turmaId: z.string().min(1).max(40) }),
  z.object({ tipo: z.literal("produto"), produtoId: z.string().min(1).max(40) }),
  z.object({ tipo: z.literal("digitados"), telefones: z.array(z.string().max(30)).min(1).max(200) }),
]);

export async function previaDisparo(
  ator: UsuarioAtual,
  dados: { modeloId: string; publico: Publico },
): Promise<{
  pessoas: number;
  fora: ForaDoPublico;
  custoEstimadoMicroUsd: number;
  gastoDoMesMicroUsd: number;
  comprometidoMicroUsd: number;
  limiteMicroUsd: number;
}> {
  exigir(ator);
  const { modeloId, publico } = z.object({ modeloId: z.string().min(1).max(40), publico: esquemaPublico }).parse(dados);
  const modelo = await modeloDoDisparo(modeloId);
  const { pessoas, fora } = await resolverPublico(publico, modelo.categoria);
  const { precos, limite } = await precosELimite();
  return {
    pessoas: pessoas.length,
    fora,
    custoEstimadoMicroUsd: custoEstimado(pessoas.length, modelo.categoria, precos),
    gastoDoMesMicroUsd: await gastoDoMes(new Date()),
    comprometidoMicroUsd: await comprometidoMicroUsd(),
    limiteMicroUsd: limite,
  };
}

// ---------- salvar ----------

const esquemaVariavel = z.union([
  z.object({ campo: z.enum(["nome", "primeiro_nome", "turma", "data_formatura"]) }).strict(),
  z.object({ fixo: z.string().trim().min(1, "Preencha o valor fixo.").max(200) }).strict(),
]);

const esquemaDisparo = z.object({
  id: z.string().min(1).max(40).optional(),
  titulo: z.string().trim().min(1, "Dê um título ao disparo.").max(120, "O título pode ter no máximo 120 caracteres."),
  modeloId: z.string().min(1).max(40),
  publico: esquemaPublico,
  variaveis: z.record(z.string().regex(/^\d+$/), esquemaVariavel),
  agendadoPara: horarioLocalSaoPaulo,
});

export async function salvarDisparo(ator: UsuarioAtual, dados: unknown): Promise<{ id: string }> {
  exigir(ator);
  const v = esquemaDisparo.parse(dados);
  const modelo = await modeloDoDisparo(v.modeloId);
  const esperadas = variaveisDoTexto(modelo.corpo).map(String);
  const recebidas = Object.keys(v.variaveis);
  if (esperadas.length !== recebidas.length || esperadas.some((n) => !recebidas.includes(n))) {
    throw new ErroNegocio("Preencha uma variável para cada {{n}} do texto do modelo, sem sobrar nenhuma.");
  }
  const { pessoas } = await resolverPublico(v.publico, modelo.categoria);
  const agendadoPara = new Date(`${v.agendadoPara}:00-03:00`);
  const campos = { titulo: v.titulo, modeloId: v.modeloId, publico: v.publico, variaveis: v.variaveis, agendadoPara };

  return prisma.$transaction(async (tx) => {
    let id: string;
    if (v.id) {
      const r = await tx.disparoOficial.updateMany({ where: { id: v.id, situacao: "rascunho" }, data: campos });
      if (r.count === 0) {
        const atual = await tx.disparoOficial.findUnique({ where: { id: v.id }, select: { id: true } });
        throw new ErroNegocio(atual ? "Só é possível editar um disparo em rascunho." : "Disparo não encontrado.");
      }
      id = v.id;
    } else {
      id = (await tx.disparoOficial.create({ data: { ...campos, criadoPorId: ator.id }, select: { id: true } })).id;
    }
    await registrarAuditoria(
      {
        usuarioId: ator.id,
        acao: v.id ? "whatsapp.oficial.disparo.editar" : "whatsapp.oficial.disparo.criar",
        entidade: "DisparoOficial",
        entidadeId: id,
        diff: { pessoas: pessoas.length },
      },
      tx,
    );
    return { id };
  });
}

// ---------- aprovar, cancelar, reenviar ----------

export async function aprovarDisparo(ator: UsuarioAtual, id: string): Promise<void> {
  exigir(ator);
  const disparo = await prisma.disparoOficial.findUnique({ where: { id } });
  if (!disparo) throw new ErroNegocio("Disparo não encontrado.");
  if (disparo.situacao !== "rascunho") throw new ErroNegocio("Só é possível aprovar um disparo em rascunho.");
  const modelo = await modeloDoDisparo(disparo.modeloId);
  if (modelo.situacao !== "aprovado") throw new ErroNegocio("O modelo ainda não foi aprovado pela Meta.");
  const agora = new Date();
  if (disparo.agendadoPara.getTime() < agora.getTime() - TOLERANCIA_AGENDA_MS) {
    throw new ErroNegocio("O horário do disparo já passou. Escolha um horário futuro.");
  }
  const publico = esquemaPublico.parse(disparo.publico);
  const variaveis = z.record(z.string(), esquemaVariavel).parse(disparo.variaveis) as VariaveisDisparo;
  const { pessoas } = await resolverPublico(publico, modelo.categoria);
  if (pessoas.length === 0) throw new ErroNegocio("Nenhuma pessoa pode receber este disparo.");

  const { precos } = await precosELimite();
  const custo = custoEstimado(pessoas.length, modelo.categoria, precos);
  await exigirSaldo(custo, agora);

  await prisma.$transaction(async (tx) => {
    const r = await tx.disparoOficial.updateMany({
      where: { id, situacao: "rascunho", atualizadoEm: disparo.atualizadoEm },
      data: { situacao: "aprovado", aprovadoPorId: ator.id, aprovadoEm: agora, custoEstimadoMicroUsd: custo },
    });
    if (r.count === 0) throw new ErroNegocio(MSG_MUDOU);
    await tx.envioOficial.createMany({
      data: pessoas.map((p) => ({ disparoId: id, contatoId: p.contatoId, parametros: valoresDasVariaveis(variaveis, p) })),
      skipDuplicates: true,
    });
    await registrarAuditoria(
      { usuarioId: ator.id, acao: "whatsapp.oficial.disparo.aprovar", entidade: "DisparoOficial", entidadeId: id, diff: { pessoas: pessoas.length } },
      tx,
    );
  });
}

export async function cancelarDisparo(ator: UsuarioAtual, id: string): Promise<void> {
  exigir(ator);
  await prisma.$transaction(async (tx) => {
    const disparo = await tx.disparoOficial.findUnique({ where: { id }, select: { id: true, situacao: true } });
    if (!disparo) throw new ErroNegocio("Disparo não encontrado.");
    const s = disparo.situacao;
    if (s !== "rascunho" && s !== "aprovado" && s !== "enviando") {
      throw new ErroNegocio("Só é possível cancelar um disparo em rascunho, aprovado ou enviando.");
    }
    // Mesmo em envio vira "cancelado" (não "concluido"): assim reenviarFalhas não reabre o que a pessoa parou.
    const r = await tx.disparoOficial.updateMany({ where: { id, situacao: s }, data: { situacao: "cancelado" } });
    if (r.count === 0) throw new ErroNegocio(MSG_MUDOU);
    const parados = await tx.envioOficial.updateMany({ where: { disparoId: id, situacao: "pendente" }, data: { situacao: "cancelado" } });
    await registrarAuditoria(
      { usuarioId: ator.id, acao: "whatsapp.oficial.disparo.cancelar", entidade: "DisparoOficial", entidadeId: id, diff: { pessoas: parados.count } },
      tx,
    );
  });
}

/** Devolve à fila os envios que falharam (menos de quem descadastrou). Devolve quantos voltaram. */
export async function reenviarFalhas(ator: UsuarioAtual, id: string): Promise<number> {
  exigir(ator);
  return prisma.$transaction(async (tx) => {
    const disparo = await tx.disparoOficial.findUnique({ where: { id }, select: { id: true, situacao: true, modeloId: true } });
    if (!disparo) throw new ErroNegocio("Disparo não encontrado.");
    if (disparo.situacao !== "aprovado" && disparo.situacao !== "enviando" && disparo.situacao !== "concluido") {
      throw new ErroNegocio("Só é possível reenviar as falhas de um disparo já aprovado.");
    }
    const falhas = await tx.envioOficial.findMany({
      where: { disparoId: id, situacao: "falhou" },
      select: { id: true, contato: { select: { descadastradoEm: true } } },
    });
    const ids = falhas.filter((f) => !f.contato.descadastradoEm).map((f) => f.id);
    if (ids.length === 0) return 0;
    const modelo = await modeloDoDisparo(disparo.modeloId);
    const { precos } = await precosELimite();
    await exigirSaldo(custoEstimado(ids.length, modelo.categoria, precos), new Date());
    const r = await tx.envioOficial.updateMany({
      where: { id: { in: ids }, situacao: "falhou" },
      data: { situacao: "pendente", erro: null, tentativas: { increment: 1 } },
    });
    if (r.count > 0) {
      await tx.disparoOficial.updateMany({ where: { id, situacao: "concluido" }, data: { situacao: "aprovado" } });
      await registrarAuditoria(
        { usuarioId: ator.id, acao: "whatsapp.oficial.disparo.reenviar", entidade: "DisparoOficial", entidadeId: id, diff: { pessoas: r.count } },
        tx,
      );
    }
    return r.count;
  });
}

// ---------- listar e relatório ----------

export type ContagemDisparo = { total: number; enviadas: number; entregues: number; lidas: number; falhas: number; canceladas: number; pendentes: number };

function contar(por: Partial<Record<SituacaoEnvioOficial, number>>): ContagemDisparo {
  const n = (s: SituacaoEnvioOficial) => por[s] ?? 0;
  return {
    total: Object.values(por).reduce((a, b) => a + b, 0),
    enviadas: n("enviado") + n("entregue") + n("lido"),
    entregues: n("entregue") + n("lido"),
    lidas: n("lido"),
    falhas: n("falhou"),
    canceladas: n("cancelado"),
    pendentes: n("pendente") + n("enviando"),
  };
}

export type DisparoNaLista = {
  id: string;
  titulo: string;
  modeloNome: string;
  situacao: SituacaoDisparoOficial;
  agendadoPara: Date;
  custoEstimadoMicroUsd: number;
  contagens: ContagemDisparo;
};

export async function listarDisparos(ator: UsuarioAtual): Promise<DisparoNaLista[]> {
  exigir(ator);
  const [disparos, grupos] = await Promise.all([
    prisma.disparoOficial.findMany({ include: { modelo: { select: { nome: true } } }, orderBy: { agendadoPara: "desc" } }),
    prisma.envioOficial.groupBy({ by: ["disparoId", "situacao"], _count: { _all: true } }),
  ]);
  const porDisparo = new Map<string, Partial<Record<SituacaoEnvioOficial, number>>>();
  for (const g of grupos) {
    const m = porDisparo.get(g.disparoId) ?? {};
    m[g.situacao] = g._count._all;
    porDisparo.set(g.disparoId, m);
  }
  return disparos.map((x) => ({
    id: x.id,
    titulo: x.titulo,
    modeloNome: x.modelo.nome,
    situacao: x.situacao,
    agendadoPara: x.agendadoPara,
    custoEstimadoMicroUsd: x.custoEstimadoMicroUsd,
    contagens: contar(porDisparo.get(x.id) ?? {}),
  }));
}

export type PessoaDoRelatorio = {
  nome: string;
  telefone: string;
  situacao: SituacaoEnvioOficial;
  erro: string | null;
  lidoEm: Date | null;
  resposta: string | null;
};

export type RelatorioDisparo = {
  id: string;
  titulo: string;
  situacao: SituacaoDisparoOficial;
  contagens: ContagemDisparo & { respondidas: number };
  pessoas: PessoaDoRelatorio[];
};

/** `5562991234567` vira `+55 62 •••••-4567`. */
export function telefoneMascarado(telefone: string): string {
  return `+55 ${telefone.slice(2, 4)} •••••-${telefone.slice(-4)}`;
}

export async function relatorioDisparo(ator: UsuarioAtual, id: string): Promise<RelatorioDisparo> {
  exigir(ator);
  const disparo = await prisma.disparoOficial.findUnique({ where: { id } });
  if (!disparo) throw new ErroNegocio("Disparo não encontrado.");
  const envios = await prisma.envioOficial.findMany({
    where: { disparoId: id },
    include: {
      contato: { select: { nome: true, telefone: true } },
      respostas: { select: { texto: true, recebidaEm: true }, orderBy: { recebidaEm: "desc" } },
    },
  });
  const por: Partial<Record<SituacaoEnvioOficial, number>> = {};
  for (const e of envios) por[e.situacao] = (por[e.situacao] ?? 0) + 1;
  const pessoas = envios
    .map((e) => ({
      nome: e.contato.nome,
      telefone: telefoneMascarado(e.contato.telefone),
      situacao: e.situacao,
      erro: e.erro,
      lidoEm: e.lidoEm,
      resposta: e.respostas[0] ? e.respostas[0].texto.slice(0, 200) : null,
    }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  return {
    id: disparo.id,
    titulo: disparo.titulo,
    situacao: disparo.situacao,
    contagens: { ...contar(por), respondidas: envios.filter((e) => e.respostas.length > 0).length },
    pessoas,
  };
}
